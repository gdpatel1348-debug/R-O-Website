"use client";

import { Archive, ArchiveRestore, CircleAlert, LoaderCircle, Package, Plus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import type { Product, WorkspaceAction, WorkspaceUpdate } from "@/lib/workspace";
import { FieldLabel, Modal } from "./portal-ui";

type CatalogMutation = (action: WorkspaceAction) => Promise<WorkspaceUpdate>;

export function AddProductDialog({ mutate, onAdded, onClose }: {
  mutate: CatalogMutation;
  onAdded: (product: Product) => void;
  onClose: () => void;
}) {
  const inputId = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    if (!name.trim()) { setError("Enter a product name."); return; }
    setError("");
    setWorking(true);
    try {
      const { product } = await mutate({ action: "add-product", name });
      if (!product || product.archived) throw new Error("This product isn’t available. Check the catalog and try again.");
      onAdded(product);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to add the product.");
    } finally {
      setWorking(false);
    }
  }

  return <Modal icon={<Package size={21} />} title="Add a product" description="Add a purifier, spare part, or variant to the Purchase and Sell lists on all your devices." onClose={onClose} dismissable={!working}>
    <form className="modal-form" onSubmit={submit}>
      <div className="field">
        <FieldLabel htmlFor={inputId} required>Product name</FieldLabel>
        <div className="input-shell"><input id={inputId} required autoFocus maxLength={80} placeholder="e.g. RO Membrane · 100 GPD" value={name} onChange={(event) => { setName(event.target.value); if (error) setError(""); }} disabled={working} /></div>
      </div>
      {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
      <div className="modal-actions">
        <button className="secondary-button" type="button" onClick={onClose} disabled={working}>Cancel</button>
        <button className="primary-button" type="submit" disabled={working}>{working ? <LoaderCircle size={16} className="spin" /> : <Plus size={17} />}{working ? "Adding…" : "Add product"}</button>
      </div>
    </form>
  </Modal>;
}

export type ProductChange = "remove-product" | "restore-product";

export function ProductVisibilityDialog({ product, action, mutate, onSaved, onClose }: {
  product: Product;
  action: ProductChange;
  mutate: CatalogMutation;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const removing = action === "remove-product";
  const Icon = removing ? Archive : ArchiveRestore;

  async function confirm() {
    if (working) return;
    setError("");
    setWorking(true);
    try {
      await mutate({ action, productId: product.id });
      onSaved();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to update the product. Try again.");
    } finally {
      setWorking(false);
    }
  }

  return <Modal icon={<Icon size={21} />} title={removing ? "Remove product?" : "Restore product?"} description={removing
    ? "This hides the product from Purchase and Sell on all devices. Past transactions and service reminders are kept."
    : "The product will be available in Purchase and Sell again, with its existing stock."} onClose={onClose} dismissable={!working}>
    <div className="catalog-confirm-item">
      <span className="catalog-icon"><Package size={18} /></span>
      <div><strong>{product.name}</strong><small>{product.stock.toLocaleString("en-IN")} {product.stock === 1 ? "unit" : "units"} of recorded stock</small></div>
    </div>
    {removing && <p className="catalog-confirm-note">Stock alerts pause while the product is removed. You can restore it any time from the <strong>Removed</strong> list.</p>}
    {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
    <div className="modal-actions">
      <button className="secondary-button" type="button" onClick={onClose} disabled={working}>Cancel</button>
      <button className={`primary-button ${removing ? "catalog-danger-button" : ""}`} type="button" onClick={() => { void confirm(); }} disabled={working}>
        {working ? <LoaderCircle className="spin" size={16} /> : <Icon size={17} />}
        {removing ? (working ? "Removing…" : "Remove product") : (working ? "Restoring…" : "Restore product")}
      </button>
    </div>
  </Modal>;
}
