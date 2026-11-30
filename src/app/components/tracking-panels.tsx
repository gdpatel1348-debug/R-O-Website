"use client";

import {
  Archive, ArchiveRestore, ArrowRight, Boxes, CalendarClock, CalendarDays, ChevronRight, CircleAlert, CircleCheck, Droplets,
  Package, Plus, Search, ShoppingCart, TriangleAlert, Wrench, X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  daysUntil, dueServices, formatDate, stockAlerts, stockLevel, type Product, type ServiceReminder, type WorkspaceAction, type WorkspaceUpdate,
} from "@/lib/workspace";
import { AddProductDialog, ProductVisibilityDialog, type ProductChange } from "./product-dialogs";

export type AlertDestination = "low-stock" | "service-due";

const counts = new Intl.NumberFormat("en-IN");
const stockLabels = { "not-stocked": "Not stocked", available: "In stock", low: "Low stock", out: "Out of stock", removed: "Removed" } as const;

export function StockPill({ product }: { product: Product }) {
  const level = stockLevel(product);
  return <span className={`tracking-pill stock-${level}`}><span />{stockLabels[level]}</span>;
}

export function ServicePill({ difference }: { difference: number }) {
  return <span className={`tracking-pill service-${difference < 0 ? "overdue" : difference === 0 ? "today" : "upcoming"}`}><span />{difference < 0 ? "Overdue" : difference === 0 ? "Due today" : "Upcoming"}</span>;
}

export function AttentionOverview({ products, reminders, today, onSelect }: {
  products: Product[];
  reminders: ServiceReminder[];
  today: string;
  onSelect: (destination: AlertDestination) => void;
}) {
  const stock = stockAlerts(products);
  const service = dueServices(reminders, today);
  return (
    <section className="attention-grid" aria-label="Stock and service alerts">
      <button type="button" className="attention-card stock-attention" onClick={() => onSelect("low-stock")}>
        <span className="attention-icon"><TriangleAlert size={18} strokeWidth={2} /></span>
        <span className="attention-copy"><strong>Stock alerts {stock.length > 0 && <span className="attention-count">{stock.length}</span>}</strong><span>{stock.length ? `${stock[0].name} · ${stock[0].stock ? "Only 1 left" : "Out of stock"}` : "Get alerted when only 1 unit is left."}</span></span>
        <ChevronRight size={17} className="attention-arrow" />
      </button>
      <button type="button" className="attention-card service-attention" onClick={() => onSelect("service-due")}>
        <span className="attention-icon"><CalendarClock size={19} strokeWidth={2} /></span>
        <span className="attention-copy"><strong>Service reminders {service.length > 0 && <span className="attention-count">{service.length}</span>}</strong><span>{service.length ? `${service[0].partyName} · Due ${formatDate(service[0].nextDueOn)}` : "Follow up with parties every 3 months."}</span></span>
        <ChevronRight size={17} className="attention-arrow" />
      </button>
    </section>
  );
}

function TrackingEmpty({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="empty-state tracking-empty"><span className="empty-icon">{icon}</span><h3>{title}</h3><p>{text}</p>{action}</div>;
}

function SearchField({ value, placeholder, label, onChange }: { value: string; placeholder: string; label: string; onChange: (text: string) => void }) {
  return <div className="input-shell search-shell tracking-search">
    <Search size={17} className="input-icon" aria-hidden="true" />
    <input type="search" aria-label={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    {value && <button type="button" className="icon-button clear-search" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange("")}><X size={16} /></button>}
  </div>;
}

type InventoryFilter = "all" | "attention" | "available" | "not-stocked" | "removed";
type CatalogDialog = "add" | { productId: number; action: ProductChange };
const stockSort = { out: 0, low: 1, available: 2, "not-stocked": 3, removed: 4 };

export function InventoryPanel({ products, showAlerts, onPurchase, mutate, notify }: {
  products: Product[];
  showAlerts: boolean;
  onPurchase: (productId?: number) => void;
  mutate: (action: WorkspaceAction) => Promise<WorkspaceUpdate>;
  notify: (text: string) => void;
}) {
  const [filter, setFilter] = useState<InventoryFilter>(showAlerts ? "attention" : "all");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<CatalogDialog | null>(null);
  const active = products.filter((product) => !product.archived);
  const removed = products.filter((product) => product.archived);
  const alerts = stockAlerts(active);
  const units = active.reduce((total, product) => total + product.stock, 0);
  const showingRemoved = filter === "removed";
  const source = showingRemoved ? removed : active;
  const query = search.trim().toLocaleLowerCase("en-IN");
  const visible = source.filter((product) => {
    const level = stockLevel(product);
    const matches = filter === "all" || filter === level || (filter === "available" && level === "low") ||
      (filter === "attention" && (level === "low" || level === "out"));
    return matches && product.name.toLocaleLowerCase("en-IN").includes(query);
  }).sort((a, b) => stockSort[stockLevel(a)] - stockSort[stockLevel(b)] || a.name.localeCompare(b.name, "en-IN"));
  const filters: { value: InventoryFilter; label: string; count?: number }[] = [
    { value: "all", label: "All products" }, { value: "attention", label: "Needs stock", count: alerts.length },
    { value: "available", label: "In stock" }, { value: "not-stocked", label: "Not stocked" },
    { value: "removed", label: "Removed", count: removed.length },
  ];
  const change = dialog && dialog !== "add" ? dialog : undefined;
  const selected = change ? products.find((product) => product.id === change.productId) : undefined;
  const empty = query ? { icon: <Search size={23} />, title: "No matching products", text: "Try a different product name or clear your search." }
    : showingRemoved ? { icon: <Archive size={23} />, title: "No removed products", text: "Products you remove from Purchase and Sell will appear here." }
    : !active.length ? { icon: <Package size={23} />, title: "No active products", text: "Add a product or restore one to make it available in your forms." }
    : filter === "attention" ? { icon: <CircleCheck size={23} />, title: "No stock alerts", text: "Products appear here when only one unit is left or they run out." }
    : { icon: <Search size={23} />, title: "No products in this view", text: "Try another stock filter to see more products." };

  function resetList() {
    setSearch("");
    setFilter("all");
  }

  return <>
    <section className="tracking-stats" aria-label="Inventory summary">
      <div className="surface tracking-stat"><span className="section-icon"><Boxes size={20} /></span><span><strong>{counts.format(active.length)}</strong><small>Active products</small></span></div>
      <div className="surface tracking-stat"><span className="section-icon tracking-safe"><Package size={20} /></span><span><strong>{counts.format(units)}</strong><small>Units in stock</small></span></div>
      <div className="surface tracking-stat"><span className="section-icon tracking-amber"><TriangleAlert size={20} /></span><span><strong>{counts.format(alerts.length)}</strong><small>Need restocking</small></span></div>
    </section>
    <section className="surface tracking-panel inventory-panel" aria-labelledby="inventory-list-heading">
      <div className="tracking-heading inventory-heading">
        <div className="panel-heading"><span className="section-icon"><Boxes size={21} /></span><div><h2 id="inventory-list-heading">Product inventory</h2><p>Manage the products available in Purchase and Sell.</p></div></div>
        <div className="inventory-heading-actions">
          <button className="secondary-button tracking-primary" type="button" onClick={() => onPurchase()} disabled={!active.length}><ShoppingCart size={15} />Record purchase</button>
          <button className="primary-button tracking-primary" type="button" onClick={() => setDialog("add")}><Plus size={16} />Add product</button>
        </div>
      </div>
      <div className="tracking-controls">
        <div className="tracking-filters" aria-label="Filter inventory" role="group">{filters.map(({ value, label, count }) => (
          <button type="button" key={value} className={filter === value ? "chosen" : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === "removed" && <Archive size={13} aria-hidden="true" />}{label}{Boolean(count) && <span>{count}</span>}</button>
        ))}</div>
        <SearchField label="Search products" placeholder={showingRemoved ? "Search removed products…" : "Search products…"} value={search} onChange={setSearch} />
      </div>
      {showingRemoved && removed.length > 0 && <div className="catalog-archive-tip"><Archive size={16} /><span>These products are hidden from Purchase and Sell. Restore one to use it again.</span></div>}
      {visible.length ? <div className="tracking-table-frame">
        <table className="tracking-table">
          <thead><tr><th scope="col">Product</th><th scope="col" className="stock-quantity">{showingRemoved ? "Recorded" : "Available"}</th><th scope="col" className="stock-status">Status</th><th scope="col" className="tracking-action"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{visible.map((product) => {
            const Icon = /purifier/i.test(product.name) ? Droplets : Package;
            return <tr key={product.id}>
              <th scope="row"><div className="tracking-product"><span className={`catalog-icon ${product.archived ? "catalog-icon-removed" : ""}`}><Icon size={18} /></span><span><strong>{product.name}</strong><small className="mobile-stock-status"><StockPill product={product} /></small></span></div></th>
              <td className="stock-quantity"><strong>{counts.format(product.stock)}</strong><span> {product.stock === 1 ? "unit" : "units"}</span></td>
              <td className="stock-status"><StockPill product={product} /></td>
              <td className="tracking-action">
                <div className="catalog-row-actions">
                  {product.archived ? <button type="button" className="secondary-button row-action catalog-restore" onClick={() => setDialog({ productId: product.id, action: "restore-product" })} aria-label={`Restore ${product.name}`}><ArchiveRestore size={15} /><span>Restore</span></button> : <>
                    <button type="button" className="secondary-button row-action" onClick={() => onPurchase(product.id)} aria-label={`Record purchase for ${product.name}`}><Plus size={15} /><span>Stock</span></button>
                    <button type="button" className="secondary-button row-action catalog-remove" onClick={() => setDialog({ productId: product.id, action: "remove-product" })} aria-label={`Remove ${product.name}`}><Archive size={14} /><span>Remove</span></button>
                  </>}
                </div>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <TrackingEmpty {...empty} action={query
        ? <button className="secondary-button" type="button" onClick={() => setSearch("")}>Clear search</button>
        : !showingRemoved && !active.length
          ? <button className="secondary-button" type="button" onClick={() => setDialog("add")}><Plus size={15} />Add a product</button>
          : <button className="secondary-button" type="button" onClick={resetList}>Show active products</button>} />}
      <div className="tracking-footer"><span>{visible.length} of {source.length} {showingRemoved ? "removed" : "active"} {source.length === 1 ? "product" : "products"}</span><span><CircleAlert size={14} /> {showingRemoved ? "Removal keeps transaction history." : "Sample entries don’t affect stock."}</span></div>
    </section>
    {dialog === "add" && <AddProductDialog mutate={mutate} onClose={() => setDialog(null)} onAdded={(product) => {
      setDialog(null);
      resetList();
      notify(`${product.name} is available in Purchase and Sell.`);
    }} />}
    {change && selected && <ProductVisibilityDialog product={selected} action={change.action} mutate={mutate} onClose={() => setDialog(null)} onSaved={() => {
      setDialog(null);
      notify(`${selected.name} ${change.action === "remove-product" ? "removed from Purchase and Sell." : "restored to Purchase and Sell."}`);
    }} />}
  </>;
}

type ServiceFilter = "all" | "due" | "upcoming";

export function ServicePanel({ reminders, today, showDue, onDetail, onSell }: {
  reminders: ServiceReminder[];
  today: string;
  showDue: boolean;
  onDetail: (saleId: number) => void;
  onSell: () => void;
}) {
  const [filter, setFilter] = useState<ServiceFilter>(showDue ? "due" : "all");
  const [search, setSearch] = useState("");
  const due = dueServices(reminders, today);
  const upcoming = reminders.length - due.length;
  const query = search.trim().toLocaleLowerCase("en-IN");
  const digits = /^\+?[0-9(). -]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const visible = reminders.filter((service) => {
    const needsService = service.nextDueOn <= today;
    return (filter === "all" || (filter === "due" ? needsService : !needsService)) &&
      (!query || [service.partyName, service.productName, service.mobile].some((value) => value.toLocaleLowerCase("en-IN").includes(query)) ||
        Boolean(digits && service.mobile.replace(/\D/g, "").includes(digits)));
  });
  const filters: { value: ServiceFilter; label: string; count?: number }[] = [
    { value: "all", label: "All schedules" }, { value: "due", label: "Due now", count: due.length }, { value: "upcoming", label: "Upcoming", count: upcoming },
  ];
  const noSchedule = reminders.length === 0;

  return <section className="surface tracking-panel" aria-labelledby="service-list-heading">
    <div className="tracking-heading">
      <div className="panel-heading"><span className="section-icon"><CalendarClock size={21} /></span><div><h2 id="service-list-heading">Service schedule</h2><p>See when each party’s products are due for service.</p></div></div>
      <span className="service-interval"><CalendarDays size={15} /> Every 3 months</span>
    </div>
    <div className="tracking-controls">
      <div className="tracking-filters" aria-label="Filter service reminders" role="group">{filters.map(({ value, label, count }) => <button type="button" key={value} className={filter === value ? "chosen" : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}{count !== undefined && count > 0 && <span>{count}</span>}</button>)}</div>
      <SearchField label="Search service reminders" placeholder="Search party, product, or mobile…" value={search} onChange={setSearch} />
    </div>
    {visible.length ? <ul className="service-list">
      {visible.map((service) => {
        const remaining = daysUntil(today, service.nextDueOn);
        const timing = remaining < 0 ? `${-remaining} ${remaining === -1 ? "day" : "days"} overdue` : `In ${remaining} ${remaining === 1 ? "day" : "days"}`;
        return <li key={service.saleId} className="service-row">
          <button className="service-party" type="button" onClick={() => onDetail(service.saleId)}>
            <span className={`catalog-icon ${remaining <= 0 ? "tracking-amber" : ""}`}><Wrench size={18} /></span>
            <span><strong>{service.partyName}</strong><small>{service.productName}</small></span>
          </button>
          <div className="service-date"><time dateTime={service.nextDueOn}>{formatDate(service.nextDueOn)}</time>{remaining !== 0 && <small>{timing}</small>}</div>
          <ServicePill difference={remaining} />
          <button className="secondary-button row-action service-row-action" type="button" aria-label={`View service for ${service.partyName}`} onClick={() => onDetail(service.saleId)}><span>{remaining <= 0 ? "Record service" : "Details"}</span><ChevronRight size={15} /></button>
        </li>;
      })}
    </ul> : <TrackingEmpty icon={noSchedule ? <CalendarClock size={24} /> : search ? <Search size={23} /> : <CircleCheck size={23} />}
      title={noSchedule ? "No service schedules yet" : search ? "No matching parties" : filter === "due" ? "No services due" : "No upcoming services"}
      text={noSchedule ? "When you save a sale, the party’s first service is scheduled three months later." : search ? "Try another party name, product, or mobile number." : filter === "due" ? "You’re all caught up. Upcoming reminders appear here on their due date." : "New reminders appear here when a sale or service is recorded."}
      action={noSchedule ? <button className="secondary-button" type="button" onClick={onSell}>Record a sale <ArrowRight size={15} /></button> : <button className="secondary-button" type="button" onClick={() => { setSearch(""); setFilter("all"); }}>Show all schedules</button>} />}
    <div className="tracking-footer"><span>{visible.length} of {reminders.length} {reminders.length === 1 ? "schedule" : "schedules"}</span><span><CalendarClock size={14} /> The next date is set when a service is recorded.</span></div>
  </section>;
}
