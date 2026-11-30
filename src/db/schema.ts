import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, date, index, integer, pgEnum, pgTable, primaryKey, serial, text, timestamp,
} from "drizzle-orm/pg-core";

export const entryKind = pgEnum("trade_entry_kind", ["purchase", "sell"]);
export const alertKind = pgEnum("portal_alert_kind", ["stock", "service"]);

export const portalWorkspace = pgTable("portal_workspace", {
  id: text("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const portalProducts = pgTable("portal_products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tradeEntries = pgTable("trade_entries", {
  id: serial("id").primaryKey(),
  kind: entryKind("kind").notNull(),
  productId: integer("product_id").notNull().references(() => portalProducts.id),
  transactionDate: date("transaction_date", { mode: "string" }).notNull(),
  pricePaise: bigint("price_paise", { mode: "number" }).notNull(),
  quantity: integer("quantity"),
  partyName: text("party_name"),
  mobile: text("mobile"),
  address: text("address"),
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("trade_entries_recent_idx").on(table.createdAt, table.id),
  index("trade_entries_stock_idx").on(table.productId, table.isSample),
  check("trade_entries_valid_price", sql`${table.pricePaise} between 1 and 9999999999`),
  check("trade_entries_matching_fields", sql`
    (${table.kind} = 'purchase' and ${table.quantity} is not null and ${table.quantity} between 1 and 100000
      and ${table.partyName} is null and ${table.mobile} is null and ${table.address} is null)
    or
    (${table.kind} = 'sell' and ${table.quantity} is null and ${table.partyName} is not null
      and ${table.mobile} is not null and ${table.address} is not null)
  `),
]);

export const serviceSchedules = pgTable("portal_service_schedules", {
  saleId: integer("sale_id").primaryKey().references(() => tradeEntries.id, { onDelete: "cascade" }),
  nextDueOn: date("next_due_on", { mode: "string" }).notNull(),
  lastServicedOn: date("last_serviced_on", { mode: "string" }),
}, (table) => [index("portal_service_due_idx").on(table.nextDueOn, table.saleId)]);

export const pushSettings = pgTable("portal_push_settings", {
  id: text("id").primaryKey(),
  subject: text("subject").notNull(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
});

export const pushSubscriptions = pgTable("portal_push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const alertEvents = pgTable("portal_alert_events", {
  id: text("id").primaryKey(),
  kind: alertKind("kind").notNull(),
  saleId: integer("sale_id").notNull().references(() => tradeEntries.id, { onDelete: "cascade" }),
  stockLeft: integer("stock_left"),
  dueOn: date("due_on", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("portal_alert_events_recent_idx").on(table.kind, table.createdAt),
  check("portal_alert_events_matching_fields", sql`
    (${table.kind} = 'stock' and ${table.stockLeft} is not null and ${table.stockLeft} between 0 and 1 and ${table.dueOn} is null)
    or (${table.kind} = 'service' and ${table.stockLeft} is null and ${table.dueOn} is not null)
  `),
]);

export const pushDeliveries = pgTable("portal_push_deliveries", {
  subscriptionId: integer("subscription_id").notNull().references(() => pushSubscriptions.id, { onDelete: "cascade" }),
  eventId: text("event_id").notNull().references(() => alertEvents.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow().notNull(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
}, (table) => [primaryKey({ columns: [table.subscriptionId, table.eventId] })]);
