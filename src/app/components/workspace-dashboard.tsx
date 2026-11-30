"use client";

import Image from "next/image";
import {
  ArrowRight, ArrowUpRight, Bell, Boxes, CalendarClock, CalendarDays, Check, ChevronRight, CircleAlert, Clock3,
  Droplets, LayoutGrid, RefreshCw, ShoppingCart, Smartphone, Store, Tag, TrendingUp, TriangleAlert, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import {
  dueServices, entryTotal, formatDate, formatMoney, nextServiceDate, stockAlerts,
  type EntryKind, type Product, type ServiceReminder, type TradeEntry, type WorkspaceAction, type WorkspaceData, type WorkspaceUpdate,
} from "@/lib/workspace";
import { EntryForm } from "./entry-form";
import { NotificationCenter, ServiceDetailDialog } from "./notification-center";
import { EntryDetailDialog, SampleDialog, SyncDialog } from "./portal-dialogs";
import { Brand } from "./portal-ui";
import { AttentionOverview, InventoryPanel, ServicePanel, type AlertDestination } from "./tracking-panels";
import { RecentTransactions, TransactionHistory } from "./transaction-panels";

const navigation = [
  { view: "overview", label: "Overview", short: "Overview", icon: LayoutGrid },
  { view: "purchase", label: "Purchase", short: "Purchase", icon: ShoppingCart },
  { view: "sell", label: "Sell", short: "Sell", icon: Tag },
  { view: "inventory", label: "Inventory", short: "Stock", icon: Boxes },
  { view: "service", label: "Service reminders", short: "Service", icon: CalendarClock },
  { view: "history", label: "Transaction history", short: "History", icon: Clock3 },
] as const;

type View = (typeof navigation)[number]["view"];
type Route = View | AlertDestination;
type Notice = { text: string; alert?: AlertDestination };

const viewCopy = {
  overview: { title: "Overview", description: "Manage your RO sales, stock, and service in one place." },
  purchase: { title: "Purchases", description: "Record purchases of RO products and add to your available stock." },
  sell: { title: "Sales", description: "Record a sale and automatically schedule the party’s first service." },
  inventory: { title: "Inventory", description: "Manage your RO product list, track stock, and see what needs restocking." },
  service: { title: "Service reminders", description: "Keep up with every party’s three-month service schedule." },
  history: { title: "Transaction history", description: "Review your purchase and sale records across all your devices." },
};

function subscribeRoute(listener: () => void) {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
}

function getRoute(): Route {
  const hash = window.location.hash.slice(1);
  if (hash === "low-stock" || hash === "service-due") return hash;
  return navigation.find((item) => item.view === hash)?.view ?? "overview";
}

function initialRoute(): Route { return "overview"; }

const stockKey = (item: Product) => `stock:${item.id}:${item.stock}`;
const serviceKey = (item: ServiceReminder) => `service:${item.saleId}:${item.nextDueOn}`;

function activeAlerts(workspace: WorkspaceData) {
  const stock = stockAlerts(workspace.products);
  const service = dueServices(workspace.reminders, workspace.today);
  return { stock, service, keys: new Set([...stock.map(stockKey), ...service.map(serviceKey)]) };
}

function Metrics({ products, transactions }: { products: Product[]; transactions: TradeEntry[] }) {
  const amounts = transactions.reduce((totals, entry) => {
    totals[entry.kind] += entryTotal(entry);
    if (entry.kind === "purchase") totals.purchases += 1;
    else totals.sales += 1;
    return totals;
  }, { purchase: 0, sell: 0, purchases: 0, sales: 0 });
  const active = products.filter((product) => !product.archived);
  const stock = active.reduce((total, item) => total + item.stock, 0);
  const stocked = active.filter((product) => product.stock > 0).length;
  const samples = transactions.some((entry) => entry.isSample);

  return (
    <section className="metrics-grid" aria-label="Workspace summary">
      <article className="surface metric-card">
        <span className="metric-icon metric-purple"><ShoppingCart size={21} strokeWidth={1.85} /></span>
        <div><h3>Total purchases</h3><strong>{formatMoney(amounts.purchase)}</strong><p>{amounts.purchases} {samples ? "sample " : ""}purchase {amounts.purchases === 1 ? "entry" : "entries"}</p></div>
      </article>
      <article className="surface metric-card">
        <span className="metric-icon metric-green"><TrendingUp size={22} strokeWidth={1.85} /></span>
        <div><h3>Total sales</h3><strong>{formatMoney(amounts.sell)}</strong><p>{amounts.sales} {samples ? "sample " : ""}sale {amounts.sales === 1 ? "entry" : "entries"}</p></div>
      </article>
      <article className="surface metric-card">
        <span className="metric-icon metric-blue"><Boxes size={21} strokeWidth={1.85} /></span>
        <div><h3>Units in stock</h3><strong>{stock.toLocaleString("en-IN")}</strong><p>{stocked ? `Across ${stocked} active ${stocked === 1 ? "product" : "products"}` : "No active units in stock"}</p></div>
      </article>
    </section>
  );
}

export function WorkspaceDashboard({ initialData, initialOnline, protectedPortal }: {
  initialData: WorkspaceData;
  initialOnline: boolean;
  protectedPortal: boolean;
}) {
  const route = useSyncExternalStore(subscribeRoute, getRoute, initialRoute);
  const view: View = route === "low-stock" ? "inventory" : route === "service-due" ? "service" : route;
  const [preferredMode, setPreferredMode] = useState<EntryKind>("purchase");
  const [formPreset, setFormPreset] = useState<{ id: number; serial: number }>();
  const [workspace, setWorkspace] = useState(initialData);
  const [online, setOnline] = useState(initialOnline);
  const [dialog, setDialog] = useState<"sync" | "samples" | "notifications" | null>(null);
  const [detail, setDetail] = useState<TradeEntry | null>(null);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestId = useRef(0);
  const previousAlerts = useRef(activeAlerts(initialData).keys);
  const alerts = useMemo(() => activeAlerts(workspace), [workspace]);
  const activeCount = alerts.stock.length + alerts.service.length;
  const mode = view === "purchase" || view === "sell" ? view : preferredMode;
  const activeNav = navigation.find((item) => item.view === view) ?? navigation[0];
  const page = viewCopy[view];
  const serviceDetail = workspace.reminders.find((item) => item.saleId === serviceId);
  const serviceForTrade = detail ? workspace.reminders.find((item) => item.saleId === detail.id) : undefined;

  const applyWorkspace = useCallback((result: WorkspaceData, announce: boolean) => {
    const next = activeAlerts(result);
    if (announce) {
      const newStockAlert = next.stock.find((item) => !previousAlerts.current.has(stockKey(item)));
      const newServiceAlert = next.service.find((item) => !previousAlerts.current.has(serviceKey(item)));
      if (newServiceAlert) setNotice({ text: `Service due for ${newServiceAlert.partyName}.`, alert: "service-due" });
      else if (newStockAlert) setNotice({ text: `${newStockAlert.name}: ${newStockAlert.stock === 1 ? "only 1 unit left" : "out of stock"}.`, alert: "low-stock" });
    }
    previousAlerts.current = next.keys;
    setWorkspace(result);
    setOnline(true);
  }, []);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const response = await fetch("/api/workspace", { cache: "no-store" });
      if (response.status === 401) { window.location.reload(); return; }
      if (!response.ok) throw new Error("Sync unavailable");
      const result: WorkspaceData = await response.json();
      if (requestId.current === id) applyWorkspace(result, true);
    } catch {
      if (requestId.current === id) setOnline(false);
    }
  }, [applyWorkspace]);

  useEffect(() => {
    function onVisible() { if (document.visibilityState === "visible") void refresh(); }
    function goOffline() { requestId.current += 1; setOnline(false); }
    const interval = window.setInterval(onVisible, 10_000);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.alert ? 7500 : 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function mutate(action: WorkspaceAction): Promise<WorkspaceUpdate> {
    let response: Response;
    try {
      response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
    } catch {
      setOnline(false);
      throw new Error("Unable to connect. Check your connection and refresh before trying again.");
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      if (response.status >= 500 || response.status === 401) { requestId.current += 1; setOnline(false); }
      throw new Error(response.status === 401 ? "Your session has expired. Reload the page to unlock the workspace." : result?.error || "Unable to save your changes. Try again.");
    }
    requestId.current += 1;
    applyWorkspace(result.workspace, false);
    return result;
  }

  function navigate(next: Route, scroll = true) {
    if (next === "purchase" || next === "sell") setPreferredMode(next);
    if (getRoute() !== next) {
      const oldURL = window.location.href;
      const newURL = new URL(`#${next}`, oldURL).href;
      window.history.pushState(null, "", newURL);
      window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL }));
    }
    if (scroll) window.scrollTo({ top: 0, behavior: "instant" });
  }

  function follow(event: MouseEvent<HTMLAnchorElement>, next: View) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (formPreset && next === "purchase" && view !== "purchase") setFormPreset(undefined);
    navigate(next);
  }

  function goToPurchase(productId?: number) {
    setFormPreset((previous) => productId ? { id: productId, serial: (previous?.serial ?? 0) + 1 } : undefined);
    navigate("purchase");
  }

  function openService(saleId: number) {
    setDialog(null);
    setDetail(null);
    setServiceId(saleId);
  }

  async function saveService(reminder: ServiceReminder) {
    const result = await mutate({ action: "complete-service", saleId: reminder.saleId, dueOn: reminder.nextDueOn });
    const updated = result.workspace.reminders.find((item) => item.saleId === reminder.saleId);
    setServiceId(null);
    setNotice({ text: `Service recorded for ${reminder.partyName}. Next: ${formatDate(updated?.nextDueOn ?? nextServiceDate(result.workspace.today))}.` });
  }

  function changeMode(next: EntryKind) {
    if (view === "overview") setPreferredMode(next);
    else navigate(next, false);
  }

  function navCount(item: View) {
    return item === "inventory" ? alerts.stock.length : item === "service" ? alerts.service.length : 0;
  }

  function sidebarLink({ view: next, label, icon: Icon }: (typeof navigation)[number]) {
    const count = navCount(next);
    return <a key={next} href={`#${next}`} aria-current={view === next ? "page" : undefined} className={view === next ? "nav-item active" : "nav-item"} onClick={(event) => follow(event, next)}>
      <Icon size={18} strokeWidth={1.85} aria-hidden="true" /><span>{label}</span>{count > 0 ? <span className={`nav-count ${next === "inventory" ? "stock-nav-count" : ""}`} aria-label={`${count} alerts`}>{count > 99 ? "99+" : count}</span> : view === next && <span className="nav-dot" />}
    </a>;
  }

  const visibleTransactions = view === "purchase" || view === "sell"
    ? workspace.transactions.filter((entry) => entry.kind === view)
    : workspace.transactions;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault();
        const content = document.getElementById("main-content");
        content?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: "instant" });
      }}>Skip to content</a>
      <aside className="sidebar" aria-label="Workspace sidebar">
        <a href="#overview" className="brand-link" onClick={(event) => follow(event, "overview")}><Brand /></a>
        <nav className="sidebar-nav" aria-label="Workspace navigation">
          <p className="nav-label">Workspace</p>
          {navigation.slice(0, 3).map(sidebarLink)}
          <p className="nav-label tracking-nav-label">Management</p>
          {navigation.slice(3).map(sidebarLink)}
        </nav>
        <div className="sidebar-footer">
          <div className="mobile-card">
            <span className="mobile-card-icon"><Smartphone size={17} strokeWidth={2} /></span>
            <h2>Sync across devices</h2>
            <p>Access your records on your PC and phone.</p>
            <button type="button" onClick={() => setDialog("sync")} className="text-button">Open on mobile <ArrowUpRight size={15} /></button>
          </div>
          <div className="workspace-meta">
            <span className="workspace-avatar"><Store size={17} strokeWidth={1.9} /></span>
            <div><strong>My workspace</strong><span>RO business portal</span></div>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <a href="#overview" onClick={(event) => follow(event, "overview")}>Workspace</a><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{activeNav.label}</span>
          </nav>
          <a href="#overview" className="mobile-brand brand-link" onClick={(event) => follow(event, "overview")}><Brand caption={false} /></a>
          <div className="topbar-actions">
            <button type="button" className={`sync-badge ${online ? "" : "offline"}`} onClick={() => setDialog("sync")} aria-label={online ? "Live sync: open on your phone" : "Sync unavailable: connection details"}>
              <span className="status-dot" />{online ? "Live sync" : "Offline"}
            </button>
            <button type="button" className="top-bell" onClick={() => setDialog("notifications")} aria-haspopup="dialog" aria-label={activeCount ? `Notifications, ${activeCount} active ${activeCount === 1 ? "alert" : "alerts"}` : "Notifications"}>
              <Bell size={18} strokeWidth={1.9} aria-hidden="true" />{activeCount > 0 && <span className="bell-count" aria-hidden="true">{activeCount > 99 ? "99+" : activeCount}</span>}
            </button>
            <button type="button" className="top-avatar" onClick={() => setDialog("sync")} aria-label="Workspace access">VD</button>
          </div>
        </header>

        <main className={`page-content ${view === "overview" ? "overview-content" : ""}`} id="main-content" tabIndex={-1}>
          <div className="page-intro">
            <div><h1>{page.title}</h1><p>{page.description}</p></div>
            <div className="date-badge"><CalendarDays size={16} aria-hidden="true" /><time dateTime={workspace.today}>{formatDate(workspace.today, true)}</time></div>
          </div>

          {!online && <div className="connection-banner" role="status"><CircleAlert size={17} /><span>Sync is unavailable. Previously loaded records are still visible.</span><button type="button" className="text-button" onClick={() => { void refresh(); }}><RefreshCw size={14} /> Retry</button></div>}

          {view === "overview" && <>
            <section className="hero ro-hero" aria-labelledby="hero-heading">
              <div className="hero-copy">
                <span className="hero-kicker"><Droplets size={13} strokeWidth={2} /> WATER PURIFIER WORKSPACE</span>
                <h2 id="hero-heading">RO Water Purifier Portal</h2>
                <p>From purchase and sale to stock alerts and after-sales service.</p>
              </div>
              <Image src="/portal-illustration.svg" alt="" width={500} height={202} className="hero-art" priority />
            </section>
            <Metrics products={workspace.products} transactions={workspace.transactions} />
            <AttentionOverview products={workspace.products} reminders={workspace.reminders} today={workspace.today} onSelect={navigate} />
          </>}

          {view === "inventory" ? <InventoryPanel key={route} products={workspace.products} showAlerts={route === "low-stock"} onPurchase={goToPurchase} mutate={mutate} notify={(text) => setNotice({ text })} /> :
            view === "service" ? <ServicePanel key={route} reminders={workspace.reminders} today={workspace.today} showDue={route === "service-due"} onDetail={openService} onSell={() => navigate("sell")} /> :
            view === "history" ? <TransactionHistory transactions={workspace.transactions} onDetail={setDetail} onSamples={() => setDialog("samples")} /> : (
              <div className="workspace-grid">
                <EntryForm key={formPreset?.serial ?? "regular"} prefilledProductId={formPreset?.id} mode={mode} onModeChange={changeMode} onManageProducts={() => navigate("inventory")} workspace={workspace} mutate={mutate} notify={(text, alert) => setNotice({ text, alert })} />
                <RecentTransactions transactions={visibleTransactions} onViewHistory={() => navigate("history")} onDetail={setDetail} onSamples={() => setDialog("samples")} />
              </div>
            )}
        </main>
      </div>

      <nav className="mobile-nav ro-mobile-nav" aria-label="Workspace navigation">
        {navigation.map(({ view: next, short, icon: Icon }) => <a key={next} href={`#${next}`} aria-current={view === next ? "page" : undefined} className={view === next ? "active" : ""} onClick={(event) => follow(event, next)}><span className="mobile-nav-icon"><Icon size={19} strokeWidth={1.9} aria-hidden="true" />{navCount(next) > 0 && <span className="mobile-nav-dot" aria-hidden="true" />}</span><span>{short}</span></a>)}
      </nav>

      {dialog === "sync" && <SyncDialog online={online} protectedPortal={protectedPortal} onClose={() => setDialog(null)} refresh={refresh} />}
      {dialog === "samples" && <SampleDialog onClose={() => setDialog(null)} onClear={async () => { await mutate({ action: "clear-samples" }); setNotice({ text: "Sample transactions removed." }); }} />}
      {dialog === "notifications" && <NotificationCenter stock={alerts.stock} services={alerts.service} onClose={() => setDialog(null)} onNavigate={(dest) => { setDialog(null); navigate(dest); }} onService={openService} />}
      {detail && <EntryDetailDialog entry={detail} onClose={() => setDetail(null)} serviceDate={serviceForTrade?.nextDueOn} onService={serviceForTrade ? () => openService(serviceForTrade.saleId) : undefined} />}
      {serviceDetail && <ServiceDetailDialog key={serviceDetail.saleId} service={serviceDetail} today={workspace.today} onClose={() => setServiceId(null)} onComplete={saveService} />}
      {notice && <div className={`notice ${notice.alert ? "notice-alert" : ""}`} role="status"><span className={`notice-icon ${notice.alert === "low-stock" ? "warn" : notice.alert ? "service" : ""}`}>{notice.alert === "low-stock" ? <TriangleAlert size={16} strokeWidth={2.3} /> : notice.alert ? <CalendarClock size={16} strokeWidth={2.3} /> : <Check size={17} strokeWidth={2.5} />}</span><span>{notice.text}</span>{notice.alert && <button type="button" className="text-button notice-action" onClick={() => { if (notice.alert) navigate(notice.alert); setNotice(null); }}>View <ArrowRight size={13} /></button>}<button type="button" className="icon-button" onClick={() => setNotice(null)} aria-label="Dismiss notification"><X size={17} /></button></div>}
    </div>
  );
}
