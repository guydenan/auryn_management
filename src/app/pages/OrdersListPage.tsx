import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { OrderListItem } from "../lib/types";
import StatusBadge from "../components/StatusBadge";
import { STATUSES, type Status } from "../../shared/constants";

export default function OrdersListPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<Status | "All">("All");

  useEffect(() => {
    api
      .get<OrderListItem[]>("/orders")
      .then(setOrders)
      .finally(() => setLoading(false));
  }, []);

  const filtered = statusFilter === "All" ? orders : orders.filter((o) => o.status === statusFilter);

  return (
    <div>
      <div className="page-header">
        <h1>Orders</h1>
        <Link to="/orders/new">
          <button>New order</button>
        </Link>
      </div>

      <div className="filter-bar">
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
          </tbody>
        </table>
      )}
    </div>
  );
}
