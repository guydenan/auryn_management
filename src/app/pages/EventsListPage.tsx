import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { EventListItem, Customer } from "../lib/types";
import StatusBadge from "../components/StatusBadge";
import { STATUSES, EVENT_TYPES, type Status, type EventType } from "../../shared/constants";

export default function EventsListPage() {
  const [events, setEvents] = useState<EventListItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<Status | "All">("All");
  const [typeFilter, setTypeFilter] = useState<EventType | "All">("All");
  const [customerFilter, setCustomerFilter] = useState<number | "All">("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortDir, setSortDir] = useState<"nearest" | "oldest">("nearest");

  useEffect(() => {
    Promise.all([api.get<EventListItem[]>("/events"), api.get<Customer[]>("/customers")]).then(([ev, cu]) => {
      setEvents(ev);
      setCustomers(cu);
      setLoading(false);
    });
  }, []);

  const filtered = useMemo(() => {
    let rows = events;
    if (statusFilter !== "All") rows = rows.filter((e) => e.status === statusFilter);
    if (typeFilter !== "All") rows = rows.filter((e) => e.eventType === typeFilter);
    if (customerFilter !== "All") rows = rows.filter((e) => e.customerId === customerFilter);
    if (dateFrom) rows = rows.filter((e) => e.date >= dateFrom);
    if (dateTo) rows = rows.filter((e) => e.date <= dateTo);

    const sorted = [...rows].sort((a, b) => {
      const cmp = a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date);
      return sortDir === "nearest" ? -cmp : cmp;
    });
    return sorted;
  }, [events, statusFilter, typeFilter, customerFilter, dateFrom, dateTo, sortDir]);

  return (
    <div>
      <div className="page-header">
        <h1>Events Schedule</h1>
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
          Type
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as EventType | "All")}>
            <option value="All">All</option>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Customer
          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value === "All" ? "All" : Number(e.target.value))}
          >
            <option value="All">All</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </select>
        </label>
        <label>
          From date
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label>
          To date
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        <button type="button" onClick={() => setSortDir((d) => (d === "nearest" ? "oldest" : "nearest"))}>
          {sortDir === "nearest" ? "Nearest first" : "Oldest first"}
        </button>
      </div>

      {loading ? (
        <div className="page-loading">Loading…</div>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Event</th>
              <th>Order</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Type</th>
              <th>Content</th>
              <th>Duration</th>
              <th>Price excl. VAT</th>
              <th>Price incl. VAT</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e) => (
              <tr key={e.id}>
                <td>{e.date}</td>
                <td>{e.time}</td>
                <td>{e.name}</td>
                <td>
                  <Link to={`/orders/${e.orderId}`}>{e.orderName}</Link>
                </td>
                <td>{e.customerName}</td>
                <td>
                  <StatusBadge status={e.status} />
                </td>
                <td>{e.eventType}</td>
                <td>{e.contentName ?? "—"}</td>
                <td>{e.durationMinutes} min</td>
                <td>₪{e.priceExclVat.toFixed(2)}</td>
                <td>₪{e.priceInclVat.toFixed(2)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={11} className="muted">
                  No events match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
