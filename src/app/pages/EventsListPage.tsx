import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { EventListItem, Customer, EventContentItem } from "../lib/types";
import StatusSelect from "../components/StatusSelect";
import StatusBadge from "../components/StatusBadge";
import Modal from "../components/Modal";
import CalendarSyncWarning from "../components/CalendarSyncWarning";
import TimeInput from "../components/TimeInput";
import { formatDate } from "../lib/format";
import { EVENT_STATUSES, EVENT_TYPES, toInclVat, manualEventStatusOptions, type EventStatus, type EventType } from "../../shared/constants";

/** Local date as YYYY-MM-DD, offset by a number of days. */
function localIso(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const COMING_SOON_DAYS = 30;

type View = "all" | "upcoming" | "canceled";

const VIEWS: { id: View; label: string }[] = [
  { id: "all", label: "All events" },
  { id: "upcoming", label: `Coming soon (${COMING_SOON_DAYS} days)` },
  { id: "canceled", label: "Canceled" },
];

type EditDraft = {
  name: string;
  status: EventStatus;
  date: string;
  time: string;
  eventType: EventType;
  contentId: number;
  durationMinutes: number;
  transportMinutes: number;
  venue: string;
  priceExclVat: number;
  notes: string;
};

export default function EventsListPage() {
  const [events, setEvents] = useState<EventListItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [contentOptions, setContentOptions] = useState<EventContentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [view, setView] = useState<View>("all");
  const [statusFilter, setStatusFilter] = useState<EventStatus | "All">("All");
  const [typeFilter, setTypeFilter] = useState<EventType | "All">("All");
  const [customerFilter, setCustomerFilter] = useState<number | "All">("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortDir, setSortDir] = useState<"newest" | "oldest">("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [editingEvent, setEditingEvent] = useState<EventListItem | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);

  function load() {
    setLoading(true);
    Promise.all([
      api.get<EventListItem[]>("/events"),
      api.get<Customer[]>("/customers"),
      api.get<EventContentItem[]>("/event-content"),
    ]).then(([ev, cu, ct]) => {
      setEvents(ev);
      setCustomers(cu);
      setContentOptions(ct);
      setLoading(false);
    });
  }

  useEffect(load, []);

  const filtered = useMemo(() => {
    // Canceled events only show in the Canceled view.
    let rows = view === "canceled" ? events.filter((e) => e.status === "Canceled") : events.filter((e) => e.status !== "Canceled");
    if (view === "upcoming") {
      const from = localIso();
      const to = localIso(COMING_SOON_DAYS);
      rows = rows.filter((e) => e.date >= from && e.date <= to);
    } else {
      if (dateFrom) rows = rows.filter((e) => e.date >= dateFrom);
      if (dateTo) rows = rows.filter((e) => e.date <= dateTo);
    }
    if (statusFilter !== "All") rows = rows.filter((e) => e.status === statusFilter);
    if (typeFilter !== "All") rows = rows.filter((e) => e.eventType === typeFilter);
    if (customerFilter !== "All") rows = rows.filter((e) => e.customerId === customerFilter);

    // Coming soon always lists the soonest event first; the other views follow the sort toggle (newest first by default).
    const ascending = view === "upcoming" || sortDir === "oldest";
    return [...rows].sort((a, b) => {
      const cmp = a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date);
      return ascending ? cmp : -cmp;
    });
  }, [events, view, statusFilter, typeFilter, customerFilter, dateFrom, dateTo, sortDir]);

  const statusOptions = view === "canceled" ? [] : EVENT_STATUSES.filter((s) => s !== "Canceled");

  function changeView(next: View) {
    setView(next);
    setStatusFilter("All");
  }

  const activeFilterCount =
    (statusFilter !== "All" ? 1 : 0) +
    (typeFilter !== "All" ? 1 : 0) +
    (customerFilter !== "All" ? 1 : 0) +
    (view !== "upcoming" && dateFrom ? 1 : 0) +
    (view !== "upcoming" && dateTo ? 1 : 0);

  async function quickStatusChange(id: number, status: EventStatus) {
    const previous = events;
    setEvents((rows) => rows.map((r) => (r.id === id ? { ...r, status } : r)));
    setStatusUpdatingId(id);
    try {
      await api.patch(`/events/${id}`, { status });
    } catch {
      setEvents(previous);
    } finally {
      setStatusUpdatingId(null);
    }
  }

  function startEdit(e: EventListItem) {
    setEditingEvent(e);
    setError(null);
    setDraft({
      name: e.name,
      status: e.status,
      date: e.date,
      time: e.time,
      eventType: e.eventType,
      contentId: e.contentId,
      durationMinutes: e.durationMinutes,
      transportMinutes: e.transportMinutes,
      venue: e.venue ?? "",
      priceExclVat: e.priceExclVat,
      notes: e.notes ?? "",
    });
  }

  function cancelEdit() {
    setEditingEvent(null);
    setDraft(null);
    setError(null);
  }

  async function saveEdit() {
    if (!draft || !editingEvent) return;
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/events/${editingEvent.id}`, {
        name: draft.name,
        status: draft.status,
        date: draft.date,
        time: draft.time,
        eventType: draft.eventType,
        contentId: draft.contentId,
        durationMinutes: draft.durationMinutes,
        transportMinutes: draft.transportMinutes,
        venue: draft.venue || null,
        priceExclVat: draft.priceExclVat,
        notes: draft.notes || null,
      });
      setEditingEvent(null);
      setDraft(null);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save event");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Events Schedule</h1>
      </div>

      <div className="status-chips view-tabs">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className={`status-chip ${view === v.id ? "active" : ""}`} onClick={() => changeView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>

      <button type="button" className="filters-toggle" onClick={() => setFiltersOpen((v) => !v)}>
        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""} {filtersOpen ? "▲" : "▼"}
      </button>

      <div className={`filters-section ${filtersOpen ? "open" : ""}`}>
        <div className="filter-bar filter-row">
          {statusOptions.length > 0 && (
          <label>
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as EventStatus | "All")}>
              <option value="All">All</option>
              {statusOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          )}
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
          {view !== "upcoming" && (
            <>
              <label>
                From date
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </label>
              <label>
                To date
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </label>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                  }}
                >
                  Clear dates
                </button>
              )}
              <button type="button" onClick={() => setSortDir((d) => (d === "newest" ? "oldest" : "newest"))}>
                {sortDir === "newest" ? "Newest first" : "Oldest first"}
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="page-loading">Loading…</div>
      ) : (
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th className="row-num">#</th>
              <th></th>
              <th>When</th>
              <th>Event</th>
              <th>Order</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Type</th>
              <th>Content</th>
              <th>Venue</th>
              <th>Duration</th>
              <th>Price excl. VAT</th>
              <th>Price incl. VAT</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e, idx) => (
              <tr key={e.id}>
                <td className="row-num">{idx + 1}</td>
                <td>
                  <button type="button" className="icon-button" onClick={() => startEdit(e)} aria-label="Edit event">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                </td>
                <td className="when-cell">
                  <div className="when-chip">
                    <div className="when-date">{formatDate(e.date)}</div>
                    <div className="when-time">{e.time}</div>
                  </div>
                </td>
                <td>
                  <span className="name-chip">{e.name}</span>
                  {e.calendarSyncError && (
                    <div>
                      <CalendarSyncWarning
                        eventId={e.id}
                        error={e.calendarSyncError}
                        onChange={(calendarSyncError) =>
                          setEvents((rows) => rows.map((r) => (r.id === e.id ? { ...r, calendarSyncError } : r)))
                        }
                      />
                    </div>
                  )}
                </td>
                <td>
                  <Link to={`/orders/${e.orderId}`} className="order-name-chip">
                    {e.orderName}
                  </Link>
                </td>
                <td>
                  <span className="name-chip">{e.customerName}</span>
                </td>
                <td>
                  {(() => {
                    const options = manualEventStatusOptions(e.status, !!e.billingInvoiceId);
                    return options.length > 0 ? (
                      <StatusSelect
                        value={e.status}
                        options={options}
                        disabled={statusUpdatingId === e.id}
                        onChange={(status) => quickStatusChange(e.id, status)}
                      />
                    ) : (
                      <StatusBadge status={e.status} />
                    );
                  })()}
                </td>
                <td>{e.eventType}</td>
                <td className="content-cell">{e.contentName ?? "—"}</td>
                <td>{e.venue ?? "—"}</td>
                <td>{e.durationMinutes} min</td>
                <td>₪{e.priceExclVat.toFixed(2)}</td>
                <td>₪{e.priceInclVat.toFixed(2)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={13} className="muted">
                  {view === "upcoming"
                    ? `No events in the next ${COMING_SOON_DAYS} days.`
                    : view === "canceled"
                      ? "No canceled events."
                      : "No events match these filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}

      {editingEvent && draft && (
        <Modal title={`Edit event — ${editingEvent.name}`} onClose={cancelEdit}>
          <div className="form-grid">
            <label>
              Name
              <input value={draft.name} onChange={(ev) => setDraft({ ...draft, name: ev.target.value })} />
            </label>
            <label>
              Status
              {(() => {
                const options = manualEventStatusOptions(editingEvent.status, !!editingEvent.billingInvoiceId);
                return options.length > 0 ? (
                  <select value={draft.status} onChange={(ev) => setDraft({ ...draft, status: ev.target.value as EventStatus })}>
                    {options.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div>
                    <StatusBadge status={draft.status} />
                  </div>
                );
              })()}
            </label>
            <label>
              Date
              <input type="date" value={draft.date} onChange={(ev) => setDraft({ ...draft, date: ev.target.value })} />
            </label>
            <label>
              Time
              <TimeInput value={draft.time} onChange={(time) => setDraft({ ...draft, time })} />
            </label>
            <label>
              Transport time (minutes)
              <input
                type="number"
                min={0}
                value={draft.transportMinutes}
                onChange={(ev) => setDraft({ ...draft, transportMinutes: Number(ev.target.value) })}
              />
            </label>
            <label>
              Event type
              <select
                value={draft.eventType}
                onChange={(ev) => setDraft({ ...draft, eventType: ev.target.value as EventType })}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Content
              <select value={draft.contentId} onChange={(ev) => setDraft({ ...draft, contentId: Number(ev.target.value) })}>
                {contentOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.language})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Duration (minutes)
              <input
                type="number"
                min={1}
                value={draft.durationMinutes}
                onChange={(ev) => setDraft({ ...draft, durationMinutes: Number(ev.target.value) })}
              />
            </label>
            <label>
              Venue
              <input value={draft.venue} onChange={(ev) => setDraft({ ...draft, venue: ev.target.value })} />
            </label>
            <label>
              Price excl. VAT
              <input
                type="number"
                min={0}
                step="0.01"
                value={draft.priceExclVat}
                onChange={(ev) => setDraft({ ...draft, priceExclVat: Number(ev.target.value) })}
              />
            </label>
            <label>
              Price incl. VAT (18%)
              <input type="text" readOnly value={`₪${toInclVat(Number(draft.priceExclVat) || 0).toFixed(2)}`} />
            </label>
            <label className="span-2">
              Notes
              <textarea rows={2} value={draft.notes} onChange={(ev) => setDraft({ ...draft, notes: ev.target.value })} />
            </label>
          </div>

          {error && <div className="error-text">{error}</div>}
          <div className="modal-footer">
            <button type="button" onClick={saveEdit} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" className="link-button" onClick={cancelEdit}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
