"use client";

import Image from "next/image";
import {
  Check, CircleAlert, Clipboard, FlaskConical, LoaderCircle, LogOut, ReceiptText,
  RefreshCw, Smartphone, WifiOff,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { entryTotal, formatDate, formatMoney, type TradeEntry } from "@/lib/workspace";
import { Modal, TypePill } from "./portal-ui";

export function SyncDialog({ online, protectedPortal, onClose, refresh }: {
  online: boolean;
  protectedPortal: boolean;
  onClose: () => void;
  refresh: () => Promise<void>;
}) {
  const [qr, setQr] = useState("");
  const [qrFailed, setQrFailed] = useState(false);
  const [copyResult, setCopyResult] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const urlInput = useRef<HTMLInputElement>(null);
  const location = typeof window === "undefined" ? null : window.location;
  const url = location ? `${location.origin}${location.pathname}` : "";
  const host = location?.hostname ?? "";
  const previewLink = host.endsWith(".e2b.app") || ["localhost", "127.0.0.1", "[::1]"].includes(host);

  useEffect(() => {
    if (!url) return;
    let active = true;
    import("qrcode").then((module) => module.default.toDataURL(url, {
      width: 300,
      margin: 3,
      errorCorrectionLevel: "M",
      color: { dark: "#2a1b54", light: "#ffffff" },
    })).then((data) => { if (active) setQr(data); })
      .catch(() => { if (active) setQrFailed(true); });
    return () => { active = false; };
  }, [url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyResult("Link copied.");
    } catch {
      urlInput.current?.focus();
      urlInput.current?.select();
      setCopyResult(document.execCommand("copy") ? "Link copied." : "Link selected. Copy it to share.");
    }
  }

  async function signOut() {
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/session", { method: "DELETE" });
      if (!response.ok) throw new Error("Unable to sign out. Please try again.");
      window.location.reload();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to sign out.");
      setWorking(false);
    }
  }

  const copied = copyResult === "Link copied.";
  return (
    <Modal icon={<Smartphone size={21} />} title="Open on your phone" description="Scan this QR code with your phone camera or open the same link on another device." onClose={onClose} dismissable={!working}>
      {url && !qrFailed && <div className="qr-wrap">
        <div className="qr-frame">{qr ? <Image src={qr} alt="QR code for the workspace link" width={162} height={162} unoptimized /> : <LoaderCircle size={24} className="spin" aria-label="Generating QR code" />}</div>
      </div>}
      <div className="field">
        <label className="field-label" htmlFor="workspace-link">Workspace link</label>
        <div className="copy-link-row"><div className="input-shell"><input ref={urlInput} id="workspace-link" readOnly value={url} onFocus={(event) => event.target.select()} /></div>
          <button type="button" className="secondary-button" onClick={copy}>{copied ? <Check size={16} /> : <Clipboard size={16} />}{copied ? "Copied" : "Copy"}</button></div>
        <span className="sr-only" role="status">{copyResult}</span>
      </div>
      <div className={`sync-tip ${online ? "" : "offline"}`}>
        {online ? <span className="status-dot" /> : <WifiOff size={17} />}
        <p>{online ? "Saved entries refresh automatically on connected devices." : "Sync is unavailable. Check your connection and try again."}</p>
        {!online && <button type="button" className="text-button" onClick={() => { void refresh(); }}><RefreshCw size={14} /> Retry</button>}
      </div>
      {previewLink && <p className="sharing-note">A local or private preview may not open on your phone. Use the deployed workspace link on both devices.</p>}
      {!protectedPortal && <p className="sharing-note">Enable a workspace passcode before sharing access to real customer records.</p>}
      {protectedPortal && <div className="modal-actions"><button type="button" className="secondary-button" onClick={signOut} disabled={working}><LogOut size={16} /> Sign out</button></div>}
      {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
    </Modal>
  );
}

export function SampleDialog({ onClose, onClear }: { onClose: () => void; onClear: () => Promise<void> }) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  async function clear() {
    setWorking(true);
    setError("");
    try {
      await onClear();
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to remove the sample records.");
      setWorking(false);
    }
  }
  return (
    <Modal icon={<FlaskConical size={21} />} title="Sample transactions" description="These RO examples don’t affect real stock or create service reminders. They disappear when you save your first real entry. You can also remove them now without changing your product options." onClose={onClose} dismissable={!working}>
      {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
      <div className="modal-actions">
        <button className="secondary-button" type="button" onClick={onClose} disabled={working}>Keep for now</button>
        <button className="primary-button" type="button" onClick={clear} disabled={working}>{working && <LoaderCircle size={16} className="spin" />}{working ? "Removing…" : "Remove sample data"}</button>
      </div>
    </Modal>
  );
}

export function EntryDetailDialog({ entry, onClose, serviceDate, onService }: {
  entry: TradeEntry;
  onClose: () => void;
  serviceDate?: string;
  onService?: () => void;
}) {
  const purchase = entry.kind === "purchase";
  return (
    <Modal icon={<ReceiptText size={21} />} title={entry.productName} description={purchase ? "Purchase details" : "Sale details"} onClose={onClose}>
      <div className="detail-heading"><TypePill kind={entry.kind} /><span>{formatDate(entry.transactionDate, true)}</span>{entry.isSample && <span className="detail-sample">Sample data</span>}</div>
      <dl className="detail-grid">
        {purchase ? <>
          <div><dt>Purchase price per unit</dt><dd>{formatMoney(entry.pricePaise)}</dd></div>
          <div><dt>Quantity</dt><dd>{entry.quantity} {entry.quantity === 1 ? "unit" : "units"}</dd></div>
        </> : <>
          <div><dt>Party name</dt><dd>{entry.partyName}</dd></div>
          <div><dt>Mobile number</dt><dd>{entry.mobile && !entry.isSample ? <a href={`tel:${entry.mobile.replace(/[^+\d]/g, "")}`}>{entry.mobile}</a> : entry.mobile}</dd></div>
          <div className="span-fields"><dt>Address</dt><dd>{entry.address}</dd></div>
          {serviceDate && <div className="span-fields"><dt>Next service</dt><dd>{formatDate(serviceDate)}</dd></div>}
        </>}
      </dl>
      <div className="total-strip"><span>{purchase ? "Total purchase amount" : "Selling price"}</span><strong>{formatMoney(entryTotal(entry))}</strong></div>
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Close</button>{serviceDate && onService && <button type="button" className="primary-button" onClick={onService}>View service</button>}</div>
    </Modal>
  );
}
