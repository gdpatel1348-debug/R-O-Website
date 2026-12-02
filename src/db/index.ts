import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { Pool } from "pg";

type AppDb = NodePgDatabase;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __vyaparPgReady?: Promise<void>;
  __vyaparPgDb?: AppDb;
  __vyaparLocalPglite?: PGlite;
  __vyaparLocalPgliteReady?: Promise<void>;
  __vyaparLocalDb?: PgliteDatabase;
};

const SCHEMA_SQL = `
DO $$ BEGIN
  CREATE TYPE trade_entry_kind AS ENUM ('purchase', 'sell');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE portal_alert_kind AS ENUM ('stock', 'service');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS portal_workspace (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS portal_products (
  id serial PRIMARY KEY,
  name text NOT NULL,
  name_key text NOT NULL UNIQUE,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trade_entries (
  id serial PRIMARY KEY,
  kind trade_entry_kind NOT NULL,
  product_id integer NOT NULL REFERENCES portal_products(id),
  transaction_date date NOT NULL,
  price_paise bigint NOT NULL,
  quantity integer,
  party_name text,
  mobile text,
  address text,
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trade_entries_valid_price CHECK (price_paise BETWEEN 1 AND 9999999999),
  CONSTRAINT trade_entries_matching_fields CHECK (
    (kind = 'purchase' AND quantity IS NOT NULL AND quantity BETWEEN 1 AND 100000
      AND party_name IS NULL AND mobile IS NULL AND address IS NULL)
    OR
    (kind = 'sell' AND quantity IS NULL AND party_name IS NOT NULL
      AND mobile IS NOT NULL AND address IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS trade_entries_recent_idx ON trade_entries (created_at, id);
CREATE INDEX IF NOT EXISTS trade_entries_stock_idx ON trade_entries (product_id, is_sample);

CREATE TABLE IF NOT EXISTS portal_service_schedules (
  sale_id integer PRIMARY KEY REFERENCES trade_entries(id) ON DELETE CASCADE,
  next_due_on date NOT NULL,
  last_serviced_on date
);

CREATE INDEX IF NOT EXISTS portal_service_due_idx ON portal_service_schedules (next_due_on, sale_id);

CREATE TABLE IF NOT EXISTS portal_push_settings (
  id text PRIMARY KEY,
  subject text NOT NULL,
  public_key text NOT NULL,
  private_key text NOT NULL
);

CREATE TABLE IF NOT EXISTS portal_push_subscriptions (
  id serial PRIMARY KEY,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS portal_alert_events (
  id text PRIMARY KEY,
  kind portal_alert_kind NOT NULL,
  sale_id integer NOT NULL REFERENCES trade_entries(id) ON DELETE CASCADE,
  stock_left integer,
  due_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portal_alert_events_matching_fields CHECK (
    (kind = 'stock' AND stock_left IS NOT NULL AND stock_left BETWEEN 0 AND 1 AND due_on IS NULL)
    OR (kind = 'service' AND stock_left IS NULL AND due_on IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS portal_alert_events_recent_idx ON portal_alert_events (kind, created_at);

CREATE TABLE IF NOT EXISTS portal_push_deliveries (
  subscription_id integer NOT NULL REFERENCES portal_push_subscriptions(id) ON DELETE CASCADE,
  event_id text NOT NULL REFERENCES portal_alert_events(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  PRIMARY KEY (subscription_id, event_id)
);
`;

function resolveLocalDataDir() {
  if (!process.env.VERCEL) {
    const projectDir = path.join(process.cwd(), ".local-db");
    try {
      fs.accessSync(process.cwd(), fs.constants.W_OK);
      return projectDir;
    } catch {
      // Read-only deployment root (e.g., serverless container) falls back to temp storage.
    }
  }
  return path.join(os.tmpdir(), "vyapardesk-local-db");
}

async function ensureRemoteSchema(pool: Pool) {
  const client = await pool.connect();
  try {
    const check = await client.query<{ ready: string | null }>(
      "SELECT to_regclass('public.portal_push_deliveries')::text AS ready",
    );
    if (check.rows[0]?.ready) return;

    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(84291043)");
      await client.query(SCHEMA_SQL);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  } finally {
    client.release();
  }
}

function getRemoteDb(databaseUrl: string): AppDb {
  if (!globalForDb.__vyaparPgDb) {
    const pool = globalForDb.__arenaNextJsPostgresqlPool ?? new Pool({ connectionString: databaseUrl });
    globalForDb.__arenaNextJsPostgresqlPool = pool;

    const ensureReady = () => {
      if (!globalForDb.__vyaparPgReady) {
        globalForDb.__vyaparPgReady = ensureRemoteSchema(pool).catch((error) => {
          globalForDb.__vyaparPgReady = undefined;
          throw error;
        });
      }
      return globalForDb.__vyaparPgReady;
    };

    const wrappedPool = new Proxy(pool, {
      get(target, prop) {
        if (prop === "query") {
          return async (...args: unknown[]) => {
            await ensureReady();
            return (target.query as (...a: unknown[]) => unknown)(...args);
          };
        }
        if (prop === "connect") {
          return async (...args: unknown[]) => {
            await ensureReady();
            return (target.connect as (...a: unknown[]) => unknown)(...args);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    globalForDb.__vyaparPgDb = drizzlePg(wrappedPool);
  }
  return globalForDb.__vyaparPgDb;
}

function getLocalDb(): AppDb {
  if (!globalForDb.__vyaparLocalDb) {
    const client = globalForDb.__vyaparLocalPglite ?? new PGlite(resolveLocalDataDir());
    globalForDb.__vyaparLocalPglite = client;

    const ensureReady = () => {
      if (!globalForDb.__vyaparLocalPgliteReady) {
        globalForDb.__vyaparLocalPgliteReady = client.exec(SCHEMA_SQL).then(
          () => undefined,
          (error) => {
            globalForDb.__vyaparLocalPgliteReady = undefined;
            throw error;
          },
        );
      }
      return globalForDb.__vyaparLocalPgliteReady;
    };

    const wrappedClient = new Proxy(client, {
      get(target, prop) {
        if (prop === "query") {
          return async (...args: Parameters<PGlite["query"]>) => {
            await ensureReady();
            return target.query(...args);
          };
        }
        if (prop === "transaction") {
          return async (...args: Parameters<PGlite["transaction"]>) => {
            await ensureReady();
            return target.transaction(...args);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    globalForDb.__vyaparLocalDb = drizzlePglite(wrappedClient);
  }
  return globalForDb.__vyaparLocalDb as unknown as AppDb;
}

function getDb(): AppDb {
  const databaseUrl = process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();
  return databaseUrl ? getRemoteDb(databaseUrl) : getLocalDb();
}

export const db: AppDb = new Proxy({} as AppDb, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
