"use client";

import {
  ArrowRight, ChevronLeft, ChevronRight, Clock3, Download, FlaskConical, ListFilter,
  ReceiptText, Search, X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { entryTotal, formatDate, formatMoney, type EntryKind, type TradeEntry } from "@/lib/workspace";
import { EntryIcon, TypePill } from "./portal-ui";

function SampleTag({ onClick }: { onClick: () => void }) {
  return <button type="button" className="sample-tag" onClick={onClick}><FlaskConical size={13} /> Sample data</button>;
}

function EmptyTransactions({ searching = false, onReset }: { searching?: boolean; onReset?: () => void }) {
  const Icon = searching ? Search : ReceiptText;
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={24} strokeWidth={1.7} /></span>
      <h3>{searching ? "No matching transactions" : "No transactions yet"}</h3>
      <p>{searching ? "Try another search or change the transaction type." : "Your purchases and sales will show up here after you save them."}</p>
      {searching && <button className="secondary-button" type="button" onClick={onReset}>Clear filters</button>}
    </div>
  );
}

export function RecentTransactions({ transactions, onViewHistory, onDetail, onSamples }: {
  transactions: TradeEntry[];
  onViewHistory: () => void;
  onDetail: (entry: TradeEntry) => void;
  onSamples: () => void;
}) {
  const recent = transactions.slice(0, 4);
  const hasSamples = transactions.some((entry) => entry.isSample);
  return (
    <section className="surface recent-panel" aria-labelledby="recent-heading">
      <div className="recent-header">
        <div className="panel-heading">
          <span className="section-icon"><Clock3 size={20} /></span>
          <div><h2 id="recent-heading">Recent transactions</h2><p>Your latest purchases and sales.</p></div>
        </div>
        <button type="button" className="secondary-button view-all" onClick={onViewHistory}>View all <ArrowRight size={15} /></button>
      </div>
      {recent.length > 0 ? <>
        <div className="recent-columns" aria-hidden="true"><span>Transaction</span><span>Amount</span></div>
        <ul className="recent-list">
          {recent.map((entry) => <li key={entry.id}>
            <button type="button" className="transaction-row" onClick={() => onDetail(entry)}>
              <EntryIcon kind={entry.kind} />
              <span className="transaction-main"><strong>{entry.productName}</strong><span>{formatDate(entry.transactionDate)}</span></span>
              <span className="transaction-amount"><strong>{formatMoney(entryTotal(entry))}</strong><TypePill kind={entry.kind} /></span>
            </button>
          </li>)}
        </ul>
      </> : <EmptyTransactions />}
      <div className="recent-footer">
        <span>{transactions.length > 0 ? `Showing ${recent.length} of ${transactions.length} ${transactions.length === 1 ? "transaction" : "transactions"}` : "0 transactions"}</span>
        {hasSamples && <SampleTag onClick={onSamples} />}
      </div>
    </section>
  );
}

const HISTORY_PAGE_SIZE = 8;

function csvText(value: string | number | null) {
  let text = value == null ? "" : String(value);
  if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadEntries(entries: TradeEntry[]) {
  const rows = [
    ["Date", "Type", "Product", "Party", "Mobile", "Address", "Quantity", "Price (INR)", "Total (INR)", "Sample"],
    ...entries.map((entry) => [
      entry.transactionDate, entry.kind === "purchase" ? "Purchase" : "Sale", entry.productName,
      entry.partyName, entry.mobile, entry.address, entry.quantity, (entry.pricePaise / 100).toFixed(2),
      (entryTotal(entry) / 100).toFixed(2), entry.isSample ? "Yes" : "No",
    ]),
  ];
  const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(csvText).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "vyapardesk-transactions.csv";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function TransactionHistory({ transactions, onDetail, onSamples }: {
  transactions: TradeEntry[];
  onDetail: (entry: TradeEntry) => void;
  onSamples: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<EntryKind | "all">("all");
  const [page, setPage] = useState(1);
  const hasSamples = transactions.some((entry) => entry.isSample);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return transactions.filter((entry) => (filter === "all" || entry.kind === filter) &&
      (!query || `${entry.productName} ${entry.partyName ?? ""} ${entry.mobile ?? ""}`.toLowerCase().includes(query)));
  }, [transactions, search, filter]);
  const pages = Math.max(1, Math.ceil(filtered.length / HISTORY_PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * HISTORY_PAGE_SIZE;
  const visible = filtered.slice(start, start + HISTORY_PAGE_SIZE);

  return (
    <section className="surface history-panel" aria-labelledby="history-heading">
      <div className="history-header">
        <div className="panel-heading">
          <span className="section-icon"><ReceiptText size={20} /></span>
          <div><h2 id="history-heading">All transactions</h2><p>Search, filter, or download your records.</p></div>
        </div>
        <button type="button" className="secondary-button export-button" disabled={!filtered.length} onClick={() => downloadEntries(filtered)}><Download size={16} /> Download CSV</button>
      </div>
      <div className="history-controls">
        <div className="input-shell search-shell">
          <Search size={17} className="input-icon" aria-hidden="true" />
          <input type="search" aria-label="Search transactions" placeholder="Search product, party, or mobile…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          {search && <button type="button" className="icon-button clear-search" aria-label="Clear search" onClick={() => { setSearch(""); setPage(1); }}><X size={16} /></button>}
        </div>
        <div className="input-shell select-shell filter-shell">
          <ListFilter size={17} className="input-icon" aria-hidden="true" />
          <select aria-label="Filter by transaction type" value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setPage(1); }}>
            <option value="all">All types</option><option value="purchase">Purchases</option><option value="sell">Sales</option>
          </select>
          <ChevronRight size={15} className="input-chevron down-chevron" aria-hidden="true" />
        </div>
        {hasSamples && <SampleTag onClick={onSamples} />}
      </div>
      {visible.length > 0 ? <div className="history-table-wrap">
        <table className="history-table">
          <thead><tr><th scope="col">Product</th><th scope="col">Type</th><th scope="col" className="history-date-col">Date</th><th scope="col" className="history-detail-col">Party / Quantity</th><th scope="col" className="history-price-col">Amount</th></tr></thead>
          <tbody>{visible.map((entry) => <tr key={entry.id}>
            <th scope="row">
              <button type="button" className="history-product-button" onClick={() => onDetail(entry)}>
                <EntryIcon kind={entry.kind} />
                <span><strong>{entry.productName}</strong><small className="history-mobile-date">{formatDate(entry.transactionDate)}</small></span>
              </button>
            </th>
            <td><TypePill kind={entry.kind} /></td>
            <td className="history-date-col">{formatDate(entry.transactionDate)}</td>
            <td className="history-detail-col">{entry.kind === "purchase" ? `${entry.quantity} ${entry.quantity === 1 ? "unit" : "units"}` : entry.partyName}</td>
            <td className="history-price-col">
              <div className="history-price-inner"><strong>{formatMoney(entryTotal(entry))}</strong><button type="button" className="icon-button" aria-label={`View details for ${entry.productName}`} onClick={() => onDetail(entry)}><ChevronRight size={16} /></button></div>
            </td>
          </tr>)}</tbody>
        </table>
      </div> : <EmptyTransactions searching={transactions.length > 0} onReset={() => { setSearch(""); setFilter("all"); setPage(1); }} />}
      <div className="history-footer">
        <span>{filtered.length ? `Showing ${start + 1}–${start + visible.length} of ${filtered.length} ${filtered.length === 1 ? "transaction" : "transactions"}` : "0 transactions"}</span>
        {pages > 1 && <div className="pagination">
          <button type="button" className="icon-button" disabled={current === 1} aria-label="Previous page" onClick={() => setPage(current - 1)}><ChevronLeft size={17} /></button>
          <span>{current} / {pages}</span>
          <button type="button" className="icon-button" disabled={current === pages} aria-label="Next page" onClick={() => setPage(current + 1)}><ChevronRight size={17} /></button>
        </div>}
      </div>
    </section>
  );
}
