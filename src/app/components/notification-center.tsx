"use client";

import {
  ArrowRight, Bell, BellRing, CalendarClock, Check, ChevronRight, CircleAlert, CircleCheck,
  ExternalLink, LoaderCircle, Phone, Smartphone, TriangleAlert, Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  daysUntil, dialNumber, formatDate, nextServiceDate, type Product, type ServiceReminder,
} from "@/lib/workspace";
import { Modal } from "./portal-ui";
import { ServicePill, type AlertDestination } from "./tracking-panels";

type PushSetup =
  | { kind: "unavailable"; message: string; openInTab?: boolean }
  | { kind: "ready"; registration: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer>; subscription: PushSubscription | null };

async function pushRequest(path: string, body?: object) {
  const response = await fetch(path, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Couldn’t reach notification settings. Try again.");
  return data;
}

async function preparePush(): Promise<PushSetup> {
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  if (appleMobile && !installed) return { kind: "unavailable", message: "On iPhone or iPad, open this portal in Safari, tap Share → Add to Home Screen, then open it from your Home Screen." };
  if (!window.isSecureContext) return { kind: "unavailable", message: "Device notifications require the deployed HTTPS portal link." };
  if (window.top !== window.self) return { kind: "unavailable", message: "Open the workspace in its own browser tab to enable notifications.", openInTab: true };
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { kind: "unavailable", message: "This browser doesn’t support device notifications. In-app alerts will still appear here." };
  }
  const [data, installedWorker] = await Promise.all([
    pushRequest("/api/notifications"),
    navigator.serviceWorker.register("/notification-worker.js", { scope: "/" }),
  ]);
  const registration = installedWorker.active ? installedWorker : await navigator.serviceWorker.ready;
  if (typeof data.publicKey !== "string") throw new Error("Notification settings aren’t ready. Try again.");
  const encoded = data.publicKey.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
  const key = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index++) key[index] = raw.charCodeAt(index);
  return { kind: "ready", registration, key, subscription: await registration.pushManager.getSubscription() };
}

function DeviceNotificationControl() {
  const [config, setConfig] = useState<PushSetup | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    preparePush().then((result) => { if (active) setConfig(result); })
      .catch(() => { if (active) setError("Couldn’t set up device notifications. Try again."); });
    return () => { active = false; };
  }, [attempt]);

  async function toggle() {
    if (!config || config.kind !== "ready" || working) return;
    setWorking(true);
    setError("");
    let freshSubscription: PushSubscription | undefined;
    try {
      if (config.subscription) {
        await pushRequest("/api/notifications", { action: "unsubscribe", endpoint: config.subscription.endpoint });
        await config.subscription.unsubscribe().catch(() => false);
        setConfig({ ...config, subscription: null });
      } else {
        // Call subscribe directly from this click, before awaiting any other work.
        freshSubscription = await config.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: config.key });
        await pushRequest("/api/notifications", { action: "subscribe", subscription: freshSubscription.toJSON() });
        setConfig({ ...config, subscription: freshSubscription });
      }
    } catch (problem) {
      if (freshSubscription) await freshSubscription.unsubscribe().catch(() => false);
      setError(Notification.permission === "denied"
        ? "Notifications are blocked. Allow them in your browser or device settings, then try again."
        : problem instanceof DOMException
          ? "Couldn’t enable notifications. Check the browser’s permissions and connection, then try again."
          : problem instanceof Error ? problem.message : "Couldn’t update notifications. Try again.");
    } finally {
      setWorking(false);
    }
  }

  const enabled = config?.kind === "ready" && Boolean(config.subscription);
  return <div className="device-settings">
    <div className="device-settings-title"><Smartphone size={18} /><div><strong>Device notifications</strong><p>Get alerts even when this portal is closed.</p></div>{enabled && <span className="device-enabled"><Check size={13} /> On</span>}</div>
    {config?.kind === "unavailable" && <><p className="device-hint">{config.message}</p>{config.openInTab && <a className="text-button" href="/" target="_blank" rel="noreferrer">Open in a new tab <ExternalLink size={13} /></a>}</>}
    {!config && !error && <p className="device-hint"><LoaderCircle size={14} className="spin" /> Checking this browser…</p>}
    {!config && error && <button type="button" className="secondary-button" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</button>}
    {config?.kind === "ready" && <>
      <button type="button" className="secondary-button device-toggle" onClick={toggle} disabled={working}>{working ? <LoaderCircle size={15} className="spin" /> : <BellRing size={15} />}{working ? "Updating…" : enabled ? "Turn off on this device" : "Enable on this device"}</button>
      <p className="device-hint">Service alerts can show the party’s name on this device’s lock screen.</p>
    </>}
    {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
  </div>;
}

export function NotificationCenter({ stock, services, onClose, onNavigate, onService }: {
  stock: Product[];
  services: ServiceReminder[];
  onClose: () => void;
  onNavigate: (destination: AlertDestination) => void;
  onService: (saleId: number) => void;
}) {
  const count = stock.length + services.length;
  return <Modal icon={<Bell size={21} />} title="Notifications" description="Stock alerts and service reminders for your workspace." onClose={onClose}>
    <div className="notification-center">
      {count > 0 ? <div className="notification-groups">
        {stock.length > 0 && <section className="notification-group" aria-label="Stock alerts">
          <div className="notification-group-heading"><strong>Stock alerts <span>{stock.length}</span></strong><button className="text-button" type="button" onClick={() => onNavigate("low-stock")}>View stock <ArrowRight size={13} /></button></div>
          {stock.slice(0, 3).map((product) => <button type="button" className="notification-item" key={product.id} onClick={() => onNavigate("low-stock")}>
            <span className="catalog-icon tracking-amber"><TriangleAlert size={17} /></span><span><strong>{product.name}</strong><small>{product.stock === 1 ? "Only 1 unit left" : "Out of stock"}</small></span><ChevronRight size={16} />
          </button>)}
        </section>}
        {services.length > 0 && <section className="notification-group" aria-label="Due service reminders">
          <div className="notification-group-heading"><strong>Service due <span>{services.length}</span></strong><button className="text-button" type="button" onClick={() => onNavigate("service-due")}>View services <ArrowRight size={13} /></button></div>
          {services.slice(0, 3).map((service) => <button type="button" className="notification-item" key={service.saleId} onClick={() => onService(service.saleId)}>
            <span className="catalog-icon"><CalendarClock size={18} /></span><span><strong>{service.partyName}</strong><small>{service.productName} · Due {formatDate(service.nextDueOn)}</small></span><ChevronRight size={16} />
          </button>)}
        </section>}
      </div> : <div className="notification-empty"><span className="section-icon tracking-safe"><CircleCheck size={20} /></span><div><strong>You’re all caught up</strong><p>One-unit stock alerts and due services will appear here.</p></div></div>}
      <DeviceNotificationControl />
    </div>
  </Modal>;
}

export function ServiceDetailDialog({ service, today, onClose, onComplete }: {
  service: ServiceReminder;
  today: string;
  onClose: () => void;
  onComplete: (reminder: ServiceReminder) => Promise<void>;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const difference = daysUntil(today, service.nextDueOn);
  async function recordService() {
    if (working) return;
    setWorking(true);
    setError("");
    try { await onComplete(service); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Couldn’t record this service."); }
    finally { setWorking(false); }
  }
  return <Modal icon={<Wrench size={21} />} title={service.partyName} description={service.productName} onClose={onClose} dismissable={!working}>
    <div className="detail-heading service-detail-heading"><ServicePill difference={difference} /><strong>Due {formatDate(service.nextDueOn, true)}</strong></div>
    <dl className="detail-grid">
      <div><dt>Sold on</dt><dd>{formatDate(service.soldOn)}</dd></div>
      <div><dt>Last serviced</dt><dd>{service.lastServicedOn ? formatDate(service.lastServicedOn) : "Not yet recorded"}</dd></div>
      <div className="span-fields"><dt>Mobile number</dt><dd><a className="call-party" href={`tel:${dialNumber(service.mobile)}`}><Phone size={14} />{service.mobile}</a></dd></div>
      <div className="span-fields"><dt>Address</dt><dd>{service.address}</dd></div>
    </dl>
    {difference <= 0 && <div className="service-next-note"><CalendarClock size={17} /><span>Recording service today sets the next reminder to <strong>{formatDate(nextServiceDate(today))}</strong>.</span></div>}
    {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={working}>Close</button>{difference <= 0 && <button type="button" className="primary-button" onClick={() => { void recordService(); }} disabled={working}>{working ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}{working ? "Saving…" : "Mark serviced"}</button>}</div>
  </Modal>;
}
