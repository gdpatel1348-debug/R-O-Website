"use client";

import {
  CalendarClock, CalendarDays, ChevronDown, CircleAlert, LoaderCircle, Package, Plus, ShoppingCart, SlidersHorizontal, Tag,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  cleanMobile, formatDate, formatMoney, LOW_STOCK_THRESHOLD, MAX_PRICE, MAX_QUANTITY, nextServiceDate, parsePrice, parseQuantity,
  type EntryKind, type WorkspaceAction, type WorkspaceData, type WorkspaceUpdate,
} from "@/lib/workspace";
import { FieldLabel } from "./portal-ui";
import { AddProductDialog } from "./product-dialogs";
import type { AlertDestination } from "./tracking-panels";

type Draft = {
  productId: string;
  price: string;
  quantity: string;
  partyName: string;
  mobile: string;
  address: string;
};

function emptyDraft(productId?: number): Draft {
  return { productId: productId === undefined ? "" : String(productId), price: "", quantity: "1", partyName: "", mobile: "", address: "" };
}

export function EntryForm({ mode, onModeChange, workspace, mutate, notify, prefilledProductId, onManageProducts }: {
  mode: EntryKind;
  onModeChange: (kind: EntryKind) => void;
  workspace: WorkspaceData;
  mutate: (action: WorkspaceAction) => Promise<WorkspaceUpdate>;
  notify: (text: string, alert?: AlertDestination) => void;
  prefilledProductId?: number;
  onManageProducts: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<EntryKind, Draft>>(() => ({ purchase: emptyDraft(prefilledProductId), sell: emptyDraft() }));
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const purchase = mode === "purchase";
  const draft = drafts[mode];
  const total = (parsePrice(draft.price) ?? 0) * (purchase ? parseQuantity(draft.quantity) ?? 0 : 1);
  const options = workspace.products.filter((item) => !item.archived);
  const product = options.find((item) => item.id === Number(draft.productId));
  const unavailable = Boolean(draft.productId && !product);
  const outOfStock = !purchase && product?.stock === 0;
  const productNote = product
    ? outOfStock ? "No stock available. Record a purchase first." : `${product.stock} ${product.stock === 1 ? "unit" : "units"} currently in stock`
    : unavailable ? "That option was removed. Select another product or restore it in Inventory."
    : !options.length ? "Add a product or restore one from Inventory to continue." : "";

  function assign<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDrafts((previous) => ({ ...previous, [mode]: { ...previous[mode], [key]: value } }));
    if (problem) setProblem("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!product) { setProblem("Select a product before saving."); return; }
    if (outOfStock) { setProblem("Record a purchase to add stock for this product before selling."); return; }
    if (parsePrice(draft.price) === null) { setProblem("Enter a price greater than ₹0 with up to two decimal places."); return; }
    if (purchase && parseQuantity(draft.quantity) === null) { setProblem("Enter a whole quantity from 1 to 100,000."); return; }
    if (!purchase && !draft.partyName.trim()) { setProblem("Enter the party name."); return; }
    if (!purchase && !cleanMobile(draft.mobile)) { setProblem("Enter a valid mobile number with 7 to 15 digits."); return; }
    if (!purchase && !draft.address.trim()) { setProblem("Enter the party address."); return; }

    setProblem("");
    setSaving(true);
    const common = { action: "record" as const, productId: product.id, price: draft.price };
    try {
      const result = await mutate(purchase
        ? { ...common, kind: "purchase", quantity: draft.quantity }
        : { ...common, kind: "sell", partyName: draft.partyName, mobile: draft.mobile, address: draft.address });
      setDrafts((previous) => ({ ...previous, [mode]: emptyDraft() }));
      const sale = result.sale;
      if (purchase) notify("Purchase saved and stock updated.");
      else if (sale && sale.stockLeft <= LOW_STOCK_THRESHOLD) {
        notify(`Sale saved. ${sale.productName}: ${sale.stockLeft === 1 ? "only 1 unit left" : "out of stock"}.`, "low-stock");
      } else if (sale) notify(`Sale saved. First service: ${formatDate(sale.nextDueOn)}.`);
      else notify("Sale saved and synced.");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Unable to save the transaction.");
    } finally {
      setSaving(false);
    }
  }

  const priceField = (
    <div className="field">
      <FieldLabel htmlFor="entry-price" required>{purchase ? "Purchase price" : "Selling price"}</FieldLabel>
      <div className="input-shell">
        <span className="input-currency" aria-hidden="true">₹</span>
        <input id="entry-price" type="number" inputMode="decimal" step="0.01" min="0.01" max={MAX_PRICE} placeholder="0.00" required value={draft.price} onChange={(event) => assign("price", event.target.value)} />
      </div>
    </div>
  );

  return (
    <section className="surface entry-panel" aria-labelledby="entry-heading">
      <div className="entry-panel-top">
        <div className="panel-heading">
          <span className="section-icon"><Plus size={21} strokeWidth={2.15} /></span>
          <div><h2 id="entry-heading">New transaction</h2><p>Record a purchase or sale of RO products.</p></div>
        </div>
        <button className="text-button manage-products" type="button" onClick={onManageProducts} disabled={saving}><SlidersHorizontal size={14} />Manage products</button>
      </div>
      <div className="mode-switch" role="group" aria-label="Transaction type">
        <button type="button" className={purchase ? "selected" : ""} aria-pressed={purchase} disabled={saving}
          onClick={() => { setProblem(""); onModeChange("purchase"); }}><ShoppingCart size={16} /> Purchase</button>
        <button type="button" className={!purchase ? "selected" : ""} aria-pressed={!purchase} disabled={saving}
          onClick={() => { setProblem(""); onModeChange("sell"); }}><Tag size={16} /> Sell</button>
      </div>

      <form onSubmit={submit}>
        <fieldset className="entry-fields" disabled={saving}>
          <legend className="sr-only">{purchase ? "Purchase details" : "Sale details"}</legend>
          <div className="field">
            <div className="field-heading"><FieldLabel htmlFor="entry-date">Date</FieldLabel><span className="auto-badge" id="auto-date-note">AUTO</span></div>
            <div className="input-shell readonly">
              <CalendarDays size={16} className="input-icon" aria-hidden="true" />
              <input id="entry-date" value={formatDate(workspace.today)} readOnly aria-describedby="auto-date-note" tabIndex={-1} />
            </div>
          </div>
          <div className="field">
            <div className="field-heading"><FieldLabel htmlFor="entry-product" required>Product</FieldLabel>
              <button className="text-button add-product" type="button" onClick={() => setProductOpen(true)} aria-haspopup="dialog"><Plus size={13} strokeWidth={2.5} /> Add product</button>
            </div>
            <div className="input-shell select-shell">
              <Package size={16} className="input-icon" aria-hidden="true" />
              <select id="entry-product" required disabled={!options.length} value={product ? draft.productId : ""} className={product ? "" : "is-placeholder"}
                aria-describedby={productNote ? "selected-stock" : undefined} onChange={(event) => assign("productId", event.target.value)}>
                <option value="" disabled>{options.length ? "Select a product" : "No active products"}</option>
                {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <ChevronDown size={16} className="input-chevron" aria-hidden="true" />
            </div>
            {productNote && <p id="selected-stock" className={`stock-field-note ${outOfStock || unavailable ? "warn" : ""}`}>{productNote}</p>}
          </div>
          {purchase ? <>
            {priceField}
            <div className="field">
              <FieldLabel htmlFor="entry-quantity" required>Quantity</FieldLabel>
              <div className="input-shell with-suffix">
                <input id="entry-quantity" type="number" inputMode="numeric" step="1" min="1" max={MAX_QUANTITY} required placeholder="1" value={draft.quantity} onChange={(event) => assign("quantity", event.target.value)} />
                <span className="input-suffix" aria-hidden="true">units</span>
              </div>
            </div>
          </> : <>
            <div className="field">
              <FieldLabel htmlFor="entry-party" required>Party name</FieldLabel>
              <div className="input-shell"><input id="entry-party" placeholder="Enter party name" required maxLength={100} value={draft.partyName} onChange={(event) => assign("partyName", event.target.value)} /></div>
            </div>
            <div className="field">
              <FieldLabel htmlFor="entry-mobile" required>Mobile number</FieldLabel>
              <div className="input-shell"><input id="entry-mobile" type="tel" inputMode="tel" placeholder="e.g. +91 98765 43210" required maxLength={26} value={draft.mobile} onChange={(event) => assign("mobile", event.target.value)} /></div>
            </div>
            <div className="field span-fields">
              <FieldLabel htmlFor="entry-address" required>Address</FieldLabel>
              <div className="input-shell textarea-shell"><textarea id="entry-address" placeholder="Enter the party address" required rows={2} maxLength={500} value={draft.address} onChange={(event) => assign("address", event.target.value)} /></div>
            </div>
            {priceField}
          </>}
        </fieldset>
        {!purchase && <p className="sale-service-note"><CalendarClock size={15} /><span>First service reminder: <strong>{formatDate(nextServiceDate(workspace.today))}</strong></span></p>}
        <div className="total-strip"><span>{purchase ? "Total purchase amount" : "Total sale amount"}</span><output>{formatMoney(total)}</output></div>
        {problem && <p className="form-error" role="alert"><CircleAlert size={16} /> {problem}</p>}
        <button className="primary-button save-button" type="submit" disabled={saving || !options.length}>
          {saving ? <LoaderCircle size={17} className="spin" /> : <Plus size={18} strokeWidth={2.25} />}
          {saving ? "Saving…" : purchase ? "Save purchase" : "Save sale"}
        </button>
      </form>

      {productOpen && <AddProductDialog mutate={mutate} onClose={() => setProductOpen(false)} onAdded={(item) => {
        assign("productId", String(item.id));
        setProductOpen(false);
        notify(`${item.name} is available in Purchase and Sell.`);
      }} />}
    </section>
  );
}
