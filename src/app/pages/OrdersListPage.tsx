import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { OrderListItem } from "../lib/types";
import StatusBadge from "../components/StatusBadge";
import StatusSelect from "../components/StatusSelect";
import { formatDate } from "../lib/format";
import { ORDER_STATUSES, ORDER_SOURCES, orderStatusOptions, type OrderStatus, type OrderSource } from "../../shared/constants";

type SortOrder = "newest" | "oldest" | "created";

const SORT_LABELS: Record<SortOrder, string> = {
  newest: "Event date: newest first",
  oldest: "Event date: oldest first",
  created: "Recently created first",
};

export default function OrdersListPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "All">("All");
  const [sourceFilter, setSourceFilter] = useState<OrderSource | "All">("All");
  const [customerFilter, setCustomerFilter] = useState<string>("All");
  const [nameFilter, setNameFilter] = useState("");
  const [upcomingOnly, setUpcomingOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  function load() {
    return api
      .get<OrderListItem[]>("/orders")
      .then(setOrders)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function quickStatusChange(orderId: number, status: OrderStatus) {
    setStatusUpdatingId(orderId);
    setStatusError(null);
    try {
      await api.patch(`/orders/${orderId}`, { status });
      await load();
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : "Failed to update status");
    } finally {
      setStatusUpdatingId(null);
    }
  }

  const customerNames = useMemo(() => Array.from(new Set(orders.map((o) => o.customerName))).sort(), [orders]);

  const filtered = useMemo(() => {
    let rows = orders;
    if (upcomingOnly) rows = rows.filter((o) => !!o.nextEventDate);
    if (statusFilter !== "All") rows = rows.filter((o) => o.status === statusFilter);
    if (sourceFilter !== "All") rows = rows.filter((o) => o.source === sourceFilter);
    if (customerFilter !== "All") rows = rows.filter((o) => o.customerName === customerFilter);
    if (nameFilter.trim()) {
      const needle = nameFilter.trim().toLowerCase();
      rows = rows.filter((o) => o.name.toLowerCase().includes(needle));
    }
    // The server returns orders newest-created first, which is the "created" order.
    if (sortOrder === "created") return rows;
    // By nearest event date; orders without events go last.
    return [...rows].sort((a, b) => {
      if (!a.nearestEventDate || !b.nearestEventDate) return a.nearestEventDate ? -1 : b.nearestEventDate ? 1 : 0;
      const cmp = a.nearestEventDate.localeCompare(b.nearestEventDate);
      return sortOrder === "newest" ? -cmp : cmp;
    });
  }, [orders, statusFilter, sourceFilter, customerFilter, nameFilter, upcomingOnly, sortOrder]);

  const activeFilterCount =
    (statusFilter !== "All" ? 1 : 0) +
    (sourceFilter !== "All" ? 1 : 0) +
    (customerFilter !== "All" ? 1 : 0) +
    (nameFilter.trim() ? 1 : 0) +
    (upcomingOnly ? 1 : 0) +
    (sortOrder !== "newest" ? 1 : 0);

  return (
    <div>
      <div className="page-header">
        <h1>Orders</h1>
        <Link to="/orders/new">
          <button>New order</button>
        </Link>
      </div>

      <button type="button" className="filters-toggle" onClick={() => setFiltersOpen((v) => !v)}>
        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""} {filtersOpen ? "▲" : "▼"}
      </button>

      <div className={`filters-section ${filtersOpen ? "open" : ""}`}>
        <div className="status-chips">
          <button
            type="button"
            className={`status-chip ${statusFilter === "All" ? "active" : ""}`}
            onClick={() => setStatusFilter("All")}
          >
            All
          </button>
          {ORDER_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              className={`status-chip ${statusFilter === s ? "active" : ""}`}
              onClick={() => setStatusFilter(s)}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="filter-bar filter-row">
          <label className="toggle-row">
            <input type="checkbox" checked={upcomingOnly} onChange={(e) => setUpcomingOnly(e.target.checked)} />
            Upcoming only
          </label>
          <label>
            Sort
            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value as SortOrder)}>
              {(Object.keys(SORT_LABELS) as SortOrder[]).map((k) => (
                <option key={k} value={k}>
                  {SORT_LABELS[k]}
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
      </div>

      {statusError && <div className="error-text">{statusError}</div>}

      {loading ? (
        <div className="page-loading">Loading…</div>
      ) : (
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th className="row-num">#</th>
              <th>Order</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Billing</th>
              <th>Source</th>
              <th>Events</th>
              <th>Total excl. VAT</th>
              <th>Total incl. VAT</th>
              <th>Nearest event</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((o, idx) => (
              <tr key={o.id}>
                <td className="row-num">{idx + 1}</td>
                <td>
                  <Link to={`/orders/${o.id}`} className="order-name-chip">
                    {o.name}
                  </Link>
                </td>
                <td>
                  <span className="name-chip">{o.customerName}</span>
                </td>
                <td>
                  {(() => {
                    const canCancel = !(o.eventStatusCounts["Complete"] || o.eventStatusCounts["Invoice Sent"] || o.eventStatusCounts["Payment Received"]);
                    const options = orderStatusOptions(o.status, canCancel);
                    return options.length > 0 ? (
                      <StatusSelect
                        value={o.status}
                        options={options}
                        disabled={statusUpdatingId === o.id}
                        onChange={(status) => quickStatusChange(o.id, status)}
                      />
                    ) : (
                      <StatusBadge status={o.status} />
                    );
                  })()}
                </td>
                <td>
                  <StatusBadge status={o.billingComplete ? "Billing complete" : "Billing not complete"} />
                </td>
                <td>{o.source}</td>
                <td>{o.numberOfEvents}</td>
                <td>₪{o.totalExclVat.toFixed(2)}</td>
                <td>₪{o.totalInclVat.toFixed(2)}</td>
                <td className="when-cell">
                  {o.nearestEventDate ? (
                    <span className={o.nextEventDate ? undefined : "muted"} title={o.nextEventDate ? "Next upcoming event" : "No upcoming events: last past event"}>
                      {formatDate(o.nearestEventDate)}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="muted">
                  No orders match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}
