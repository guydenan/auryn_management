import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { OrderListItem } from "../lib/types";
import StatusBadge from "../components/StatusBadge";
import { STATUSES, ORDER_SOURCES, type Status, type OrderSource } from "../../shared/constants";

export default function OrdersListPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<Status | "All">("All");
  const [sourceFilter, setSourceFilter] = useState<OrderSource | "All">("All");
  const [customerFilter, setCustomerFilter] = useState<string>("All");
  const [nameFilter, setNameFilter] = useState("");

  useEffect(() => {
    api
      .get<OrderListItem[]>("/orders")
      .then(setOrders)
      .finally(() => setLoading(false));
  }, []);

  const customerNames = useMemo(() => Array.from(new Set(orders.map((o) => o.customerName))).sort(), [orders]);

  const filtered = useMemo(() => {
    let rows = orders;
    if (statusFilter !== "All") rows = rows.filter((o) => o.status === statusFilter);
    if (sourceFilter !== "All") rows = rows.filter((o) => o.source === sourceFilter);
    if (customerFilter !== "All") rows = rows.filter((o) => o.customerName === customerFilter);
    if (nameFilter.trim()) {
      const needle = nameFilter.trim().toLowerCase();
      rows = rows.filter((o) => o.name.toLowerCase().includes(needle));
    }
    return rows;
  }, [orders, statusFilter, sourceFilter, customerFilter, nameFilter]);

  return (
    <div>
      <div className="page-header">
        <h1>Orders</h1>
        <Link to="/orders/new">
          <button>New order</button>
        </Link>
      </div>

      <div className="filter-bar filter-row">
        <label>
          Status
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as Status | "All")}>
            <option value="All">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Source
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as OrderSource | "All")}>
            <option value="All">All</option>
            {ORDER_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Customer
          <select value={customerFilter} onChange={(e) => setCustomerFilter(e.target.value)}>
            <option value="All">All</option>
            {customerNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Order name
          <input placeholder="Search…" value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} />
        </label>
      </div>

      {loading ? (
        <div className="page-loading">Loading…</div>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Source</th>
              <th>Events</th>
              <th>Total excl. VAT</th>
              <th>Total incl. VAT</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((o) => (
              <tr key={o.id}>
                <td>
                  <Link to={`/orders/${o.id}`}>{o.name}</Link>
                </td>
                <td>{o.customerName}</td>
                <td>
                  <StatusBadge status={o.status} />
                </td>
                <td>{o.source}</td>
                <td>{o.numberOfEvents}</td>
                <td>₪{o.totalExclVat.toFixed(2)}</td>
                <td>₪{o.totalInclVat.toFixed(2)}</td>
                <td>{new Date(o.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="muted">
                  No orders match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
