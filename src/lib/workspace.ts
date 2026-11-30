export type EntryKind = "purchase" | "sell";

export type Product = {
  id: number;
  name: string;
  stock: number;
  stocked: boolean;
  archived: boolean;
};

export type StockLevel = "available" | "low" | "out" | "not-stocked" | "removed";

export type ServiceReminder = {
  saleId: number;
  productId: number;
  productName: string;
  partyName: string;
  mobile: string;
  address: string;
  soldOn: string;
  nextDueOn: string;
  lastServicedOn: string | null;
};

export type SaleReceipt = {
  productName: string;
  stockLeft: number;
  nextDueOn: string;
};

export type TradeEntry = {
  id: number;
  kind: EntryKind;
  productId: number;
  productName: string;
  transactionDate: string;
  pricePaise: number;
  quantity: number | null;
  partyName: string | null;
  mobile: string | null;
  address: string | null;
  isSample: boolean;
};

export type WorkspaceData = {
  products: Product[];
  transactions: TradeEntry[];
  reminders: ServiceReminder[];
  today: string;
};

export type WorkspaceAction =
  | { action: "record"; kind: "purchase"; productId: number; price: string; quantity: string }
  | { action: "record"; kind: "sell"; productId: number; price: string; partyName: string; mobile: string; address: string }
  | { action: "add-product"; name: string }
  | { action: "remove-product" | "restore-product"; productId: number }
  | { action: "complete-service"; saleId: number; dueOn: string }
  | { action: "clear-samples" };

export type WorkspaceUpdate = {
  workspace: WorkspaceData;
  product?: Product;
  sale?: SaleReceipt;
};

export const MAX_QUANTITY = 100_000;
export const MAX_PRICE = 99_999_999.99;
export const LOW_STOCK_THRESHOLD = 1;
export const SERVICE_INTERVAL_MONTHS = 3;

const businessDay = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric",
});

const dateLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
});

const weekdayLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric",
});

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export function businessDate(now = new Date()) {
  const parts = businessDay.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function formatDate(value: string, showWeekday = false) {
  return (showWeekday ? weekdayLabel : dateLabel).format(new Date(`${value}T00:00:00Z`));
}

export function nextServiceDate(anchor: string) {
  const target = new Date(`${anchor}T00:00:00Z`);
  const day = target.getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + SERVICE_INTERVAL_MONTHS);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(day, end.getUTCDate()));
  return target.toISOString().slice(0, 10);
}

export function daysUntil(today: string, date: string) {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export function stockLevel(product: Product): StockLevel {
  if (product.archived) return "removed";
  if (!product.stocked) return "not-stocked";
  if (product.stock === 0) return "out";
  if (product.stock <= LOW_STOCK_THRESHOLD) return "low";
  return "available";
}

export function stockAlerts(products: Product[]) {
  return products.filter((product) => !product.archived && product.stocked && product.stock <= LOW_STOCK_THRESHOLD)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, "en-IN"));
}

export function dueServices(reminders: ServiceReminder[], today: string) {
  return reminders.filter((reminder) => reminder.nextDueOn <= today);
}

export function dialNumber(value: string) {
  return value.replace(/[^+\d]/g, "");
}

export function formatMoney(paise: number) {
  return rupees.format(paise / 100);
}

export function parsePrice(value: unknown): number | null {
  if (typeof value !== "string" || !/^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value.trim())) {
    return null;
  }
  const [whole, fractional = ""] = value.trim().split(".");
  const paise = Number(whole) * 100 + Number(fractional.padEnd(2, "0"));
  return paise > 0 ? paise : null;
}

export function parseQuantity(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= MAX_QUANTITY ? parsed : null;
}

export function cleanMobile(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const formatted = value.trim();
  const digitCount = formatted.replace(/\D/g, "").length;
  return formatted.length <= 26 && /^\+?[0-9(). -]+$/.test(formatted) && digitCount >= 7 && digitCount <= 15
    ? formatted
    : null;
}

export function entryTotal(entry: TradeEntry) {
  return entry.pricePaise * (entry.quantity ?? 1);
}
