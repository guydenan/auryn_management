import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { EventListItem } from "../lib/types";
import { EVENT_STATUSES, applyCommission, toInclVat } from "../../shared/constants";

const EARNED_STATUSES: readonly string[] = ["Complete", "Invoice Sent", "Payment Received"];

const MONTH_LABELS =["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

  // Canceled events are dropped from reporting entirely, everywhere below.
  // All amounts are net of the customer's commission (agency fee) — what is
  // actually invoiced — using the same calculation as invoice creation. Note it
  // uses each customer's current rate, not the rate at the time of invoicing.
  const yearEvents = useMemo(
    () =>
      events
        .filter((e) => e.date.slice(0, 4) === String(year) && e.status !== "Canceled")
        .map((e) => {
          const netExcl = applyCommission(e.priceExclVat, e.customerCommissionRate);
          return { ...e, netExcl, netIncl: toInclVat(netExcl) };
        }),
    [events, year]
  );
  // "Earned" = the event has happened, whether or not it's been invoiced or paid yet
  // (Complete, Invoice Sent or Payment Received), as opposed to still-pipeline
  // statuses (Lead/Invited). Interim definition; may change.
  const confirmed = useMemo(() => yearEvents.filter((e) => EARNED_STATUSES.includes(e.status)), [yearEvents]);
  const paidCount = confirmed.filter((e) => e.status === "Payment Received").length;

  const confirmedExcl = confirmed.reduce((s, e) => s + e.netExcl, 0);
  const confirmedIncl = confirmed.reduce((s, e) => s + e.netIncl, 0);
  const confirmedGrossExcl = confirmed.reduce((s, e) => s + e.priceExclVat, 0);
  const pipelineExcl = yearEvents.reduce((s, e) => s + e.netExcl, 0);
  const pipelineIncl = yearEvents.reduce((s, e) => s + e.netIncl, 0);

  const monthly = useMemo(() => {
    const totals = Array(12).fill(0);
    for (const e of confirmed) {
      const month = Number(e.date.slice(5, 7)) - 1;
      totals[month] += e.netExcl;
    }
    return totals;
  }, [confirmed]);
  const maxMonthly = Math.max(1, ...monthly);

  const byStatus = useMemo(() => {
    return EVENT_STATUSES.map((s) => {
      const rows = yearEvents.filter((e) => e.status === s);
      return {
        status: s,
        count: rows.length,
        totalExcl: rows.reduce((sum, e) => sum + e.netExcl, 0),
        totalIncl: rows.reduce((sum, e) => sum + e.netIncl, 0),
      };
    }).filter((r) => r.count > 0);
  }, [yearEvents]);

  const byCustomer = useMemo(() => {
    const map = new Map<string, { count: number; commissionRate: number; totalExcl: number }>();
    for (const e of confirmed) {
      const cur = map.get(e.customerName) ?? { count: 0, commissionRate: e.customerCommissionRate ?? 0, totalExcl: 0 };
      cur.count += 1;
      cur.totalExcl += e.netExcl;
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
          <div className="stat-label">Revenue earned (net, excl. VAT)</div>
          <div className="stat-value">{formatCurrency(confirmedExcl)}</div>
          <div className="stat-sub">
            {formatCurrency(confirmedIncl)} incl. VAT · Complete, Invoice Sent + Payment Received
            {confirmedGrossExcl > confirmedExcl &&
              ` · ${formatCurrency(confirmedGrossExcl)} before ${formatCurrency(confirmedGrossExcl - confirmedExcl)} commission`}
          </div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Pipeline revenue (net, all statuses, excl. VAT)</div>
          <div className="stat-value">{formatCurrency(pipelineExcl)}</div>
          <div className="stat-sub">{formatCurrency(pipelineIncl)} incl. VAT</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Events this year</div>
          <div className="stat-value">{yearEvents.length}</div>
          <div className="stat-sub">{confirmed.length} earned ({paidCount} paid)</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Avg. earned event value</div>
          <div className="stat-value">{formatCurrency(confirmed.length ? confirmedExcl / confirmed.length : 0)}</div>
          <div className="stat-sub">net, excl. VAT</div>
        </div>
      </div>

      <div className="chart-card">
        <h2 style={{ marginTop: 0 }}>Revenue earned by month (net, excl. VAT)</h2>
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
            <th>Net excl. VAT</th>
            <th>Net incl. VAT</th>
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
            <th>Commission</th>
            <th>Net total excl. VAT</th>
          </tr>
        </thead>
        <tbody>
          {byCustomer.map((r, idx) => (
            <tr key={r.customerName}>
              <td className="row-num">{idx + 1}</td>
              <td>{r.customerName}</td>
              <td>{r.count}</td>
              <td>{r.commissionRate > 0 ? `${r.commissionRate}%` : "—"}</td>
              <td>{formatCurrency(r.totalExcl)}</td>
            </tr>
          ))}
          {byCustomer.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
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
