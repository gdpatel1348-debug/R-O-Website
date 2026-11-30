"use client";

import { ArrowDownLeft, ArrowUpRight, Layers3, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { EntryKind } from "@/lib/workspace";

export function Brand({ caption = true }: { caption?: boolean }) {
  return (
    <span className="brand">
      <span className="brand-mark"><Layers3 size={22} strokeWidth={2} aria-hidden="true" /></span>
      <span className="brand-text">
        <span className="brand-name">Vyapar<span>Desk</span></span>
        {caption && <span className="brand-caption">RO BUSINESS WORKSPACE</span>}
      </span>
    </span>
  );
}

export function EntryIcon({ kind }: { kind: EntryKind }) {
  const Icon = kind === "purchase" ? ArrowDownLeft : ArrowUpRight;
  return <span className={`entry-icon ${kind}`}><Icon size={19} strokeWidth={2.1} aria-hidden="true" /></span>;
}

export function TypePill({ kind }: { kind: EntryKind }) {
  return <span className={`type-pill ${kind}`}><span />{kind === "purchase" ? "Purchase" : "Sale"}</span>;
}

export function FieldLabel({ htmlFor, children, required }: { htmlFor: string; children: ReactNode; required?: boolean }) {
  return <label className="field-label" htmlFor={htmlFor}>{children}{required && <span className="required-mark" aria-hidden="true"> *</span>}</label>;
}

export function Modal({ icon, title, description, onClose, children, dismissable = true }: {
  icon: ReactNode;
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
  dismissable?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return (
    <dialog
      ref={ref}
      className="portal-dialog"
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); if (dismissable) onClose(); }}
      onClick={(event) => { if (dismissable && event.target === event.currentTarget) onClose(); }}
    >
      <div className="modal-card">
        <div className="modal-top">
          <span className="section-icon">{icon}</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog" disabled={!dismissable}><X size={19} /></button>
        </div>
        <h2 id={headingId}>{title}</h2>
        <p className="modal-description" id={descriptionId}>{description}</p>
        {children}
      </div>
    </dialog>
  );
}
