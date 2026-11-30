import { db } from "@/db";
import { alertEvents, portalProducts, portalWorkspace, serviceSchedules, tradeEntries } from "@/db/schema";
import { and, asc, desc, eq, inArray, lte, notExists, sql } from "drizzle-orm";
import {
  businessDate, cleanMobile, LOW_STOCK_THRESHOLD, nextServiceDate, parsePrice, parseQuantity,
  type Product, type SaleReceipt, type ServiceReminder, type WorkspaceData, type WorkspaceUpdate,
} from "@/lib/workspace";

const starterProducts = [
  "RO + UV Water Purifier · 8 L",
  "RO Membrane · 75 GPD",
  "Sediment Filter · 10 in",
  "RO Booster Pump · 24 V",
  "Pre-Carbon Filter · 10 in",
  "RO + UV + UF Purifier · 10 L",
  "Post-Carbon Filter",
  "RO Service Kit",
];
const retiredDemoProducts = ["Wireless Mouse", "USB-C Charging Cable", "Laptop Stand", "Bluetooth Speaker", "Wireless Keyboard", "USB-C Hub"];
const catalogVersion = "ro-catalog-v1";

const samples = [
  { kind: "sell", product: 0, pricePaise: 1295000, offset: 0 },
  { kind: "purchase", product: 1, pricePaise: 95000, quantity: 6, offset: 0 },
  { kind: "sell", product: 7, pricePaise: 185000, offset: 1 },
  { kind: "purchase", product: 2, pricePaise: 32000, quantity: 12, offset: 1 },
  { kind: "sell", product: 5, pricePaise: 1575000, offset: 2 },
  { kind: "purchase", product: 0, pricePaise: 845000, quantity: 4, offset: 2 },
  { kind: "sell", product: 6, pricePaise: 55000, offset: 3 },
  { kind: "purchase", product: 3, pricePaise: 165000, quantity: 5, offset: 4 },
] as const;

function nameKey(name: string) {
  return name.normalize("NFKC").toLowerCase();
}

async function ensureWorkspace() {
  const [exists] = await db.select({ id: portalWorkspace.id }).from(portalWorkspace)
    .where(eq(portalWorkspace.id, catalogVersion)).limit(1);
  if (exists) return;

  await db.transaction(async (tx) => {
    const [claimed] = await tx.insert(portalWorkspace).values({ id: catalogVersion }).onConflictDoNothing().returning();
    if (!claimed) return;
    const [fresh] = await tx.insert(portalWorkspace).values({ id: "main" }).onConflictDoNothing().returning();
    const [realRecord] = await tx.select({ id: tradeEntries.id }).from(tradeEntries).where(eq(tradeEntries.isSample, false)).limit(1);
    const replacedSamples = await tx.delete(tradeEntries).where(eq(tradeEntries.isSample, true)).returning({ id: tradeEntries.id });
    const references = tx.select({ id: tradeEntries.id }).from(tradeEntries).where(eq(tradeEntries.productId, portalProducts.id));
    await tx.delete(portalProducts).where(and(inArray(portalProducts.nameKey, retiredDemoProducts.map(nameKey)), notExists(references)));

    const starterKeys = starterProducts.map(nameKey);
    await tx.insert(portalProducts).values(starterProducts.map((name, index) => ({ name, nameKey: starterKeys[index] })))
      .onConflictDoNothing();

    if (realRecord) {
      const historicalSales = await tx.select({ saleId: tradeEntries.id, soldOn: tradeEntries.transactionDate }).from(tradeEntries)
        .where(and(eq(tradeEntries.kind, "sell"), eq(tradeEntries.isSample, false)));
      for (let start = 0; start < historicalSales.length; start += 400) {
        await tx.insert(serviceSchedules).values(historicalSales.slice(start, start + 400).map((sale) => ({
          saleId: sale.saleId, nextDueOn: nextServiceDate(sale.soldOn),
        }))).onConflictDoNothing();
      }
      return;
    }
    if (!fresh && replacedSamples.length === 0) return;

    const catalog = await tx.select().from(portalProducts).where(inArray(portalProducts.nameKey, starterKeys));
    const byKey = new Map(catalog.map((product) => [product.nameKey, product.id]));
    const now = Date.now();

    await tx.insert(tradeEntries).values(samples.map((entry, index) => {
      const day = new Date(now - entry.offset * 86_400_000);
      const productId = byKey.get(starterKeys[entry.product]);
      if (productId === undefined) throw new Error("Starter product not found");
      const common = {
        productId, transactionDate: businessDate(day), pricePaise: entry.pricePaise, isSample: true,
        createdAt: new Date(day.getTime() - index * 60_000),
      };
      return entry.kind === "purchase"
        ? { ...common, kind: entry.kind, quantity: entry.quantity }
        : { ...common, kind: entry.kind, partyName: "Sample customer", mobile: "0000000000", address: "Example address (sample only)" };
    }));
  });
}

export async function readWorkspace(): Promise<WorkspaceData> {
  await ensureWorkspace();
  return db.transaction(async (tx) => {
    const catalog = await tx.select({ id: portalProducts.id, name: portalProducts.name, archivedAt: portalProducts.archivedAt })
      .from(portalProducts).orderBy(asc(portalProducts.nameKey));
    const rows = await tx.select({
      id: tradeEntries.id, kind: tradeEntries.kind, productId: tradeEntries.productId, productName: portalProducts.name,
      transactionDate: tradeEntries.transactionDate, pricePaise: tradeEntries.pricePaise, quantity: tradeEntries.quantity,
      partyName: tradeEntries.partyName, mobile: tradeEntries.mobile, address: tradeEntries.address, isSample: tradeEntries.isSample,
      nextDueOn: serviceSchedules.nextDueOn, lastServicedOn: serviceSchedules.lastServicedOn,
    }).from(tradeEntries)
      .innerJoin(portalProducts, eq(portalProducts.id, tradeEntries.productId))
      .leftJoin(serviceSchedules, eq(serviceSchedules.saleId, tradeEntries.id))
      .orderBy(desc(tradeEntries.createdAt), desc(tradeEntries.id));

    const balances = new Map<number, number>();
    const reminders: ServiceReminder[] = [];
    const transactions = rows.map(({ nextDueOn, lastServicedOn, ...entry }) => {
      if (!entry.isSample) {
        balances.set(entry.productId, (balances.get(entry.productId) ?? 0) + (entry.kind === "purchase" ? entry.quantity ?? 0 : -1));
        if (entry.kind === "sell" && nextDueOn && entry.partyName && entry.mobile && entry.address) {
          reminders.push({
            saleId: entry.id, productId: entry.productId, productName: entry.productName, partyName: entry.partyName,
            mobile: entry.mobile, address: entry.address, soldOn: entry.transactionDate, nextDueOn, lastServicedOn,
          });
        }
      }
      return entry;
    });
    const products = catalog.map(({ id, name, archivedAt }) => ({
      id, name, archived: archivedAt !== null, stock: Math.max(0, balances.get(id) ?? 0), stocked: balances.has(id),
    }));
    reminders.sort((a, b) => a.nextDueOn.localeCompare(b.nextDueOn) || a.partyName.localeCompare(b.partyName, "en-IN") || a.saleId - b.saleId);
    return { products, transactions, reminders, today: businessDate() };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export class WorkspaceInputError extends Error {}

function inputText(value: unknown, limit: number) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= limit && !text.includes("\u0000") ? text : null;
}

function validId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function saveProduct(rawName: unknown) {
  const name = inputText(rawName, 80)?.replace(/\s+/g, " ");
  if (!name) throw new WorkspaceInputError("Enter a product name of 1 to 80 characters.");
  const key = nameKey(name);
  const [created] = await db.insert(portalProducts).values({ name, nameKey: key }).onConflictDoNothing()
    .returning({ id: portalProducts.id });
  if (created) return created.id;
  const [existing] = await db.select({ id: portalProducts.id, archivedAt: portalProducts.archivedAt })
    .from(portalProducts).where(eq(portalProducts.nameKey, key)).limit(1);
  if (!existing) throw new Error("Unable to retrieve the product");
  if (existing.archivedAt) throw new WorkspaceInputError("A product with this name is in Inventory → Removed. Restore it instead of adding it again.");
  return existing.id;
}

async function setProductArchived(productId: unknown, archived: boolean) {
  if (!validId(productId)) throw new WorkspaceInputError("Choose a valid product.");
  const [product] = await db.update(portalProducts)
    .set({ archivedAt: archived ? sql`coalesce(${portalProducts.archivedAt}, now())` : null })
    .where(eq(portalProducts.id, productId)).returning({ id: portalProducts.id });
  if (!product) throw new WorkspaceInputError("That product isn’t in the catalog.");
}

async function recordEntry(data: Record<string, unknown>): Promise<SaleReceipt | undefined> {
  if (data.kind !== "purchase" && data.kind !== "sell") throw new WorkspaceInputError("Choose Purchase or Sell.");
  const { productId } = data;
  if (!validId(productId)) throw new WorkspaceInputError("Select a product before saving.");
  const pricePaise = parsePrice(data.price);
  if (pricePaise === null) throw new WorkspaceInputError("Enter a price greater than ₹0 with up to two decimal places.");
  const row: typeof tradeEntries.$inferInsert = { kind: data.kind, productId, pricePaise, transactionDate: businessDate() };

  if (data.kind === "purchase") {
    const quantity = parseQuantity(data.quantity);
    if (quantity === null) throw new WorkspaceInputError("Enter a whole quantity between 1 and 100,000.");
    row.quantity = quantity;
  } else {
    const partyName = inputText(data.partyName, 100);
    const mobile = cleanMobile(data.mobile);
    const address = inputText(data.address, 500);
    if (!partyName) throw new WorkspaceInputError("Enter the party name.");
    if (!mobile) throw new WorkspaceInputError("Enter a valid mobile number with 7 to 15 digits.");
    if (!address) throw new WorkspaceInputError("Enter the party address.");
    Object.assign(row, { partyName, mobile, address });
  }

  return db.transaction(async (tx) => {
    // Check catalog visibility and stock while holding the same lock used by catalog updates.
    const [product] = await tx.select({ name: portalProducts.name, archivedAt: portalProducts.archivedAt })
      .from(portalProducts).where(eq(portalProducts.id, productId)).limit(1).for("no key update");
    if (!product) throw new WorkspaceInputError("That product isn’t available. Select another product or add a new one.");
    if (product.archivedAt) throw new WorkspaceInputError("This product was removed. Choose another product or restore it in Inventory.");
    let stockLeft = 0;
    if (row.kind === "sell") {
      const [onHand] = await tx.select({ stock: sql<number>`coalesce(sum(case when ${tradeEntries.kind} = 'purchase' then ${tradeEntries.quantity} else -1 end), 0)`.mapWith(Number) })
        .from(tradeEntries).where(and(eq(tradeEntries.productId, productId), eq(tradeEntries.isSample, false)));
      if (!onHand || onHand.stock < 1) throw new WorkspaceInputError(`${product.name} is out of stock. Record a purchase to add units before selling.`);
      stockLeft = onHand.stock - 1;
    }
    await tx.delete(tradeEntries).where(eq(tradeEntries.isSample, true));
    const [saved] = await tx.insert(tradeEntries).values(row).returning({ id: tradeEntries.id });
    if (row.kind === "purchase") return undefined;
    const nextDueOn = nextServiceDate(row.transactionDate);
    await tx.insert(serviceSchedules).values({ saleId: saved.id, nextDueOn });
    if (stockLeft <= LOW_STOCK_THRESHOLD) {
      await tx.insert(alertEvents).values({ id: `stock:${saved.id}`, kind: "stock", saleId: saved.id, stockLeft });
    }
    return { productName: product.name, stockLeft, nextDueOn };
  });
}

async function completeService(saleId: unknown, dueOn: unknown) {
  if (!validId(saleId) || !validDate(dueOn)) throw new WorkspaceInputError("Choose a valid service reminder.");
  const today = businessDate();
  const [saved] = await db.update(serviceSchedules).set({ lastServicedOn: today, nextDueOn: nextServiceDate(today) })
    .where(and(eq(serviceSchedules.saleId, saleId), eq(serviceSchedules.nextDueOn, dueOn), lte(serviceSchedules.nextDueOn, today)))
    .returning({ saleId: serviceSchedules.saleId });
  if (!saved) throw new WorkspaceInputError("This service is not due or was already completed. Refresh to see the latest schedule.");
}

export async function updateWorkspace(input: unknown): Promise<WorkspaceUpdate> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new WorkspaceInputError("Choose a valid action.");
  const data = input as Record<string, unknown>;
  await ensureWorkspace();
  switch (data.action) {
    case "record": {
      const sale = await recordEntry(data);
      return { workspace: await readWorkspace(), sale };
    }
    case "add-product": {
      const id = await saveProduct(data.name);
      const workspace = await readWorkspace();
      const product: Product | undefined = workspace.products.find((item) => item.id === id);
      return { workspace, product };
    }
    case "remove-product":
    case "restore-product":
      await setProductArchived(data.productId, data.action === "remove-product");
      return { workspace: await readWorkspace() };
    case "complete-service":
      await completeService(data.saleId, data.dueOn);
      return { workspace: await readWorkspace() };
    case "clear-samples":
      await db.delete(tradeEntries).where(eq(tradeEntries.isSample, true));
      return { workspace: await readWorkspace() };
    default:
      throw new WorkspaceInputError("Choose a valid action.");
  }
}
