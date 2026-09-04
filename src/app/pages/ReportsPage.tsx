import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { EventListItem } from "../lib/types";
import { STATUSES } from "../../shared/constants";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatCurrency(n: number) {
  return `₪${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export default function ReportsPage() {
  const [events, setEvents] = useState<EventListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState<number>(new Date().getFullYear());

  useEffect(() => {
    api.get<EventListItem[]>("/events").then((rows) => {
      setEvents(rows);
      setLoading(false);
      const years = Array.from(new Set(rows.map((e) => Number(e.date.slice(0, 4))))).sort((a, b) => b - a);
      const currentYear = new Date().getFullYear();
      if (years.length && !years.includes(currentYear)) {
        setYear(years[0]);
      }
    });
  }, []);

  const years = useMemo(() => {
    const s = new Set(events.map((e) => Number(e.date.slice(0, 4))));
    s.add(new Date().getFullYear());
    return Array.from(s).sort((a, b) => b - a);
  }, [events]);

  const yearEvents = useMemo(() => events.filter((e) => e.date.slice(0, 4) === String(year)), [events, year]);
  // "Earned" = the event has happened or been paid for (Complete or Payment Received),
  // as opposed to still-pipeline statuses (Lead/Invited/etc.) or Canceled.
  const confirmed = useMemo(
    () => yearEvents.filter((e) => e.status === "Complete" || e.status === "Payment Received"),
    [yearEvents]
  );
  const paidCount = confirmed.filter((e) => e.status === "Payment Received").length;

  const confirmedExcl = confirmed.reduce((s, e) => s + e.priceExclVat, 0);
  const confirmedIncl = confirmed.reduce((s, e) => s + e.priceInclVat, 0);
  const pipelineExcl = yearEvents.reduce((s, e) => s + e.priceExclVat, 0);
  const pipelineIncl = yearEvents.reduce((s, e) => s + e.priceInclVat, 0);
  const canceledCount = yearEvents.filter((e) => e.status === "Canceled").length;

  const monthly = useMemo(() => {
    const totals = Array(12).fill(0);
    for (const e of confirmed) {
      const month = Number(e.date.slice(5, 7)) - 1;
      totals[month] += e.priceExclVat;
    }
    return totals;
  }, [confirmed]);
  const maxMonthly = Math.max(1, ...monthly);

  const byStatus = useMemo(() => {
    return STATUSES.map((s) => {
      const rows = yearEvents.filter((e) => e.status === s);
      return {
        status: s,
        count: rows.length,
        totalExcl: rows.reduce((sum, e) => sum + e.priceExclVat, 0),
        totalIncl: rows.reduce((sum, e) => sum + e.priceInclVat, 0),
      };
    }).filter((r) => r.count > 0);
  }, [yearEvents]);

  const byCustomer = useMemo(() => {
    const map = new Map<string, { count: number; totalExcl: number }>();
    for (const e of confirmed) {
      const cur = map.get(e.customerName) ?? { count: 0, totalExcl: 0 };
      cur.count += 1;
      cur.totalExcl += e.priceExclVat;
      map.set(e.customerName, cur);
    }
    return Array.from(map.entries())
      .map(([customerName, v]) => ({ customerName, ...v }))
      .sort((a, b) => b.totalExcl - a.totalExcl);
  }, [confirmed]);

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <div>
      <div className="page-header">
        <h1>Reports</h1>
        <label>
          Year
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="stat-tiles">
        <div className="stat-tile">
          <div className="stat-label">Revenue earned (excl. VAT)</div>
          <div className="stat-value">{formatCurrency(confirmedExcl)}</div>
          <div className="stat-sub">{formatCurrency(confirmedIncl)} incl. VAT · Complete + Payment Received</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Pipeline revenue (all statuses, excl. VAT)</div>
          <div className="stat-value">{formatCurrency(pipelineExcl)}</div>
          <div className="stat-sub">{formatCurrency(pipelineIncl)} incl. VAT</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Events this year</div>
          <div className="stat-value">{yearEvents.length}</div>
          <div className="stat-sub">
            {confirmed.length} earned ({paidCount} paid), {canceledCount} canceled
          </div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Avg. earned event value</div>
          <div className="stat-value">{formatCurrency(confirmed.length ? confirmedExcl / confirmed.length : 0)}</div>
          <div className="stat-sub">excl. VAT</div>
        </div>
      </div>

      <div className="chart-card">
        <h2 style={{ marginTop: 0 }}>Revenue earned by month (excl. VAT)</h2>
        <div className="bar-chart">
          {monthly.map((v, i) => (
            <div className="bar-chart-col" key={i}>
              <div className="bar-chart-value">{v > 0 ? formatCurrency(v) : ""}</div>
              <div className="bar-chart-bar" style={{ height: `${(v / maxMonthly) * 100}%` }} />
              <div className="bar-chart-label">{MONTH_LABELS[i]}</div>
            </div>
          ))}
        </div>
      </div>

      <h2>By status</h2>
      <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th className="row-num">#</th>
            <th>Status</th>
            <th>Events</th>
            <th>Total excl. VAT</th>
            <th>Total incl. VAT</th>
          </tr>
        </thead>
        <tbody>
          {byStatus.map((r, idx) => (
            <tr key={r.status}>
              <td className="row-num">{idx + 1}</td>
              <td>{r.status}</td>
              <td>{r.count}</td>
              <td>{formatCurrency(r.totalExcl)}</td>
              <td>{formatCurrency(r.totalIncl)}</td>
            </tr>
          ))}
          {byStatus.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                No events in {year}.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>

      <h2>Revenue earned by customer</h2>
      <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th className="row-num">#</th>
            <th>Customer</th>
            <th>Events</th>
            <th>Total excl. VAT</th>
          </tr>
        </thead>
        <tbody>
          {byCustomer.map((r, idx) => (
            <tr key={r.customerName}>
              <td className="row-num">{idx + 1}</td>
              <td>{r.customerName}</td>
              <td>{r.count}</td>
              <td>{formatCurrency(r.totalExcl)}</td>
            </tr>
          ))}
          {byCustomer.length === 0 && (
            <tr>
              <td colSpan={4} className="muted">
                No confirmed revenue in {year}.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
}
