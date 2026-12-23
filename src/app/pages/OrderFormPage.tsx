import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm, useFieldArray, Controller, type FieldErrors } from "react-hook-form";
import { api, ApiError } from "../lib/api";
import type { Customer, EventContentItem, OrderDetail, EventRow, BillingInvoice } from "../lib/types";
import StatusBadge from "../components/StatusBadge";
import Modal from "../components/Modal";
import CalendarSyncWarning from "../components/CalendarSyncWarning";
import TimeInput from "../components/TimeInput";
import { ORDER_STATUSES, ORDER_SOURCES, EVENT_TYPES, toInclVat, type OrderStatus } from "../../shared/constants";

type EventFormRow = {
  id?: number;
  name: string;
  notes: string;
  date: string;
  time: string;
  transportMinutes: number;
  eventType: (typeof EVENT_TYPES)[number];
  contentId: number;
  durationMinutes: number;
  venue: string;
  priceExclVat: number;
};

type OrderFormValues = {
  customerId: number;
  name: string;
  status: OrderStatus;
  notes: string;
  source: (typeof ORDER_SOURCES)[number];
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  events: EventFormRow[];
};

const FIELD_LABELS: Record<string, string> = {
  name: "name",
  customerId: "customer",
  date: "date",
  time: "time",
  transportMinutes: "transport time",
  contentId: "content",
  durationMinutes: "duration",
  priceExclVat: "price",
};

/** "a number was entered" — an empty number input comes through as NaN. */
const isNumber = (v: number) => !Number.isNaN(v) || "required";
/** The "Select …" placeholder options have the value 0. */
const isPicked = (v: number) => v > 0 || "required";

/** Lists the fields the form refused, so a blocked save always says why. */
function describeInvalid(errors: FieldErrors<OrderFormValues>): string {
  const missing: string[] = [];
  if (errors.name) missing.push("Order name");
  if (errors.customerId) missing.push("Customer");
  (errors.events ?? []).forEach?.((eventErrors, index) => {
    if (!eventErrors) return;
    const fields = Object.keys(eventErrors).filter((k) => k in FIELD_LABELS).map((k) => FIELD_LABELS[k]);
    if (fields.length > 0) missing.push(`Event ${index + 1}: ${fields.join(", ")}`);
  });
  return missing.length > 0 ? `Please fill in: ${missing.join("; ")}` : "Please check the highlighted fields";
}

const emptyEvent: EventFormRow = {
  name: "",
  notes: "",
  date: "",
  time: "",
  transportMinutes: 0,
  eventType: "Talk",
  contentId: 0,
  durationMinutes: 60,
  venue: "",
  priceExclVat: 0,
};

export default function OrderFormPage() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [contentOptions, setContentOptions] = useState<EventContentItem[]>([]);
  const [invoices, setInvoices] = useState<OrderDetail["invoices"]>([]);
  const [originalEvents, setOriginalEvents] = useState<EventRow[]>([]);
  const [billingInvoices, setBillingInvoices] = useState<BillingInvoice[]>([]);
  const [billingComplete, setBillingComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!isNew);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSelection, setPickerSelection] = useState<number[]>([]);
  const [pickerSaving, setPickerSaving] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  const { register, control, handleSubmit, reset, watch, getValues, setValue } = useForm<OrderFormValues>({
    defaultValues: {
      customerId: 0,
      name: "",
      status: "Lead",
      notes: "",
      source: "Direct",
      contactName: "",
      contactPhone: "",
      contactEmail: "",
      events: [emptyEvent],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "events" });
  const watchedEvents = watch("events");
  const currentStatus = watch("status");
  const orderName = watch("name");

  // The order's first event takes the order's name by default. It follows the order
  // name while typing, until someone gives the event a name of its own.
  const previousOrderName = useRef("");
  useEffect(() => {
    const first = getValues("events.0");
    if (first && !first.id && (first.name === "" || first.name === previousOrderName.current)) {
      setValue("events.0.name", orderName);
    }
    previousOrderName.current = orderName;
  }, [orderName, getValues, setValue]);

  function refreshOrder() {
    if (isNew) return;
    return api.get<OrderDetail>(`/orders/${id}`).then((order) => {
      reset({
        customerId: order.customerId,
        name: order.name,
        status: order.status,
        notes: order.notes ?? "",
        source: order.source,
        contactName: order.contactName ?? "",
        contactPhone: order.contactPhone ?? "",
        contactEmail: order.contactEmail ?? "",
        events: order.events.map((e) => ({
          id: e.id,
          name: e.name,
          notes: e.notes ?? "",
          date: e.date,
          time: e.time,
          transportMinutes: e.transportMinutes,
          eventType: e.eventType,
          contentId: e.contentId,
          durationMinutes: e.durationMinutes,
          venue: e.venue ?? "",
          priceExclVat: e.priceExclVat,
        })),
      });
      setInvoices(order.invoices);
      setOriginalEvents(order.events);
      setBillingInvoices(order.billingInvoices);
      setBillingComplete(order.billingComplete);
      setLoading(false);
    });
  }

  useEffect(() => {
    api.get<Customer[]>("/customers").then(setCustomers);
    api.get<EventContentItem[]>("/event-content").then(setContentOptions);
  }, []);

  useEffect(() => {
    refreshOrder();
  }, [id, isNew, reset]);

  async function onSubmit(values: OrderFormValues) {
    setError(null);
    setSaving(true);
    const payload = {
      customerId: Number(values.customerId),
      name: values.name,
      status: values.status,
      notes: values.notes || null,
      source: values.source,
      contactName: values.contactName || null,
      contactPhone: values.contactPhone || null,
      contactEmail: values.contactEmail || null,
      events: values.events.map((e) => ({
        ...(e.id ? { id: e.id } : {}),
        name: e.name,
        notes: e.notes || null,
        date: e.date,
        time: e.time,
        transportMinutes: Number(e.transportMinutes),
        eventType: e.eventType,
        contentId: Number(e.contentId),
        durationMinutes: Number(e.durationMinutes),
        venue: e.venue || null,
        priceExclVat: Number(e.priceExclVat),
      })),
    };
    try {
      if (isNew) {
        const created = await api.post<{ id: number }>("/orders", payload);
        navigate(`/orders/${created.id}`);
      } else {
        const updated = await api.patch<OrderDetail>(`/orders/${id}`, payload);
        // Stay on the order if any event failed to sync, so the calendar warning is visible.
        if (updated.events.some((e) => e.calendarSyncError)) await refreshOrder();
        else navigate("/orders");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save order");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    const formData = new FormData();
    formData.append("file", file);
    const invoice = await api.post<OrderDetail["invoices"][number]>(`/orders/${id}/invoices`, formData);
    setInvoices((prev) => [invoice, ...prev]);
    e.target.value = "";
  }

  async function handleDeleteInvoice(invoiceId: number) {
    await api.delete(`/invoices/${invoiceId}`);
    setInvoices((prev) => prev.filter((inv) => inv.id !== invoiceId));
  }

  const eligibleEvents = originalEvents.filter((e) => e.status === "Complete" && !e.billingInvoiceId);
  const canCancelOrder = !originalEvents.some((e) => e.status === "Complete" || e.status === "Invoice Sent" || e.status === "Payment Received");

  function openPicker() {
    setPickerSelection(eligibleEvents.map((e) => e.id));
    setPickerError(null);
    setPickerOpen(true);
  }

  function togglePicked(eventId: number) {
    setPickerSelection((prev) => (prev.includes(eventId) ? prev.filter((x) => x !== eventId) : [...prev, eventId]));
  }

  async function createInvoice() {
    if (!id || pickerSelection.length === 0) return;
    setPickerSaving(true);
    setPickerError(null);
    try {
      await api.post(`/orders/${id}/billing-invoices`, { eventIds: pickerSelection });
      setPickerOpen(false);
      await refreshOrder();
    } catch (err) {
      setPickerError(err instanceof ApiError ? err.message : "Failed to create invoice");
    } finally {
      setPickerSaving(false);
    }
  }

  async function markPaid(invoiceId: number) {
    await api.post(`/billing-invoices/${invoiceId}/mark-paid`, {});
    await refreshOrder();
  }

  if (loading) return <div className="page-loading">Loading…</div>;

  const totalExclVat = watchedEvents.reduce((sum, e) => sum + (Number(e.priceExclVat) || 0), 0);
  const totalInclVat = watchedEvents.reduce((sum, e) => sum + toInclVat(Number(e.priceExclVat) || 0), 0);

  return (
    <div>
      <div className="page-header">
        <h1>{isNew ? "New order" : "Edit order"}</h1>
        {!isNew && (
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <StatusBadge status={currentStatus} />
            <StatusBadge status={billingComplete ? "Billing complete" : "Billing not complete"} />
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit(onSubmit, (errors) => setError(describeInvalid(errors)))}>
        <div className="card form-grid">
          <label>
            Order name *
            <input {...register("name", { required: true })} />
          </label>
          <label>
            Customer *
            <select {...register("customerId", { required: true, valueAsNumber: true, validate: isPicked })}>
              <option value={0} disabled>
                Select a customer
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status *
            <select {...register("status")}>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s} disabled={s === "Canceled" && !canCancelOrder}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Source *
            <select {...register("source")}>
              {ORDER_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="span-2">
            Notes
            <textarea {...register("notes")} rows={2} />
          </label>
        </div>

        <h2>Contact person</h2>
        <div className="card form-grid">
          <label>
            Name
            <input {...register("contactName")} />
          </label>
          <label>
            Phone
            <input {...register("contactPhone")} />
          </label>
          <label>
            Email
            <input type="email" {...register("contactEmail")} />
          </label>
        </div>

        <div className="page-header">
          <h2>Events</h2>
          <button type="button" onClick={() => append({ ...emptyEvent, name: fields.length === 0 ? getValues("name") : "" })}>
            Add event
          </button>
        </div>

        {fields.map((field, index) => {
          const dbId = watchedEvents[index]?.id;
          const original = dbId ? originalEvents.find((e) => e.id === dbId) : undefined;
          return (
            <div key={field.id} className="card event-row">
              <div className="event-row-header">
                <strong>Event {index + 1}</strong>
                {original ? <StatusBadge status={original.status} /> : <StatusBadge status="Lead" />}
                {original?.calendarSyncError && (
                  <CalendarSyncWarning
                    eventId={original.id}
                    error={original.calendarSyncError}
                    onChange={(calendarSyncError) =>
                      setOriginalEvents((prev) => prev.map((e) => (e.id === original.id ? { ...e, calendarSyncError } : e)))
                    }
                  />
                )}
                <button type="button" className="link-button danger" onClick={() => remove(index)}>
                  Remove
                </button>
              </div>
              <div className="form-grid">
                <label>
                  Name *
                  <input {...register(`events.${index}.name`, { required: true })} />
                </label>
                <label>
                  Date *
                  <input type="date" {...register(`events.${index}.date`, { required: true })} />
                </label>
                <label>
                  Time *
                  <Controller
                    control={control}
                    name={`events.${index}.time`}
                    rules={{ required: true }}
                    render={({ field }) => <TimeInput ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
                  />
                </label>
                <label>
                  Transport time (minutes) *
                  <input type="number" min={0} {...register(`events.${index}.transportMinutes`, { required: true, valueAsNumber: true, validate: isNumber })} />
                </label>
                <label>
                  Event type *
                  <select {...register(`events.${index}.eventType`)}>
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Content *
                  <select {...register(`events.${index}.contentId`, { required: true, valueAsNumber: true, validate: isPicked })}>
                    <option value={0} disabled>
                      Select content
                    </option>
                    {contentOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.language})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Duration (minutes) *
                  <input type="number" min={1} {...register(`events.${index}.durationMinutes`, { required: true, valueAsNumber: true, validate: isNumber })} />
                </label>
                <label>
                  Venue
                  <input {...register(`events.${index}.venue`)} placeholder="e.g. Beit Ariela, Tel Aviv" />
                </label>
                <label>
                  Price excl. VAT *
                  <input type="number" min={0} step="0.01" {...register(`events.${index}.priceExclVat`, { required: true, valueAsNumber: true, validate: isNumber })} />
                </label>
                <label>
                  Price incl. VAT (18%)
                  <input type="text" readOnly value={`₪${toInclVat(Number(watchedEvents[index]?.priceExclVat) || 0).toFixed(2)}`} />
                </label>
                <label className="span-2">
                  Notes
                  <textarea rows={2} {...register(`events.${index}.notes`)} />
                </label>
              </div>
            </div>
          );
        })}

        <div className="card totals-card">
          <div>
            <span className="muted">Events</span> {watchedEvents.length}
          </div>
          <div>
            <span className="muted">Total excl. VAT</span> ₪{totalExclVat.toFixed(2)}
          </div>
          <div>
            <span className="muted">Total incl. VAT</span> ₪{totalInclVat.toFixed(2)}
          </div>
        </div>

        {error && <div className="error-text">{error}</div>}
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save order"}
        </button>
      </form>

      {!isNew && (
        <div className="invoices-section">
          <div className="page-header">
            <h2>Billing</h2>
            <button type="button" onClick={openPicker} disabled={eligibleEvents.length === 0}>
              Create invoice
            </button>
          </div>
          {billingInvoices.length === 0 && <p className="muted">No invoices created yet.</p>}
          {billingInvoices.map((inv) => (
            <div key={inv.id} className="card">
              <div>
                <StatusBadge status={inv.status === "Paid" ? "Payment Received" : "Invoice Sent"} /> Document {inv.greenInvoiceDocumentId}
              </div>
              <div className="muted">Covers: {inv.events.map((e) => `${e.name} (${e.date})`).join(", ")}</div>
              <a href={`/api/billing-invoices/${inv.id}/download`} target="_blank" rel="noreferrer">
                View document
              </a>
              {inv.status === "Sent" && (
                <div>
                  <button type="button" onClick={() => markPaid(inv.id)}>
                    Mark paid
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!isNew && (
        <div className="invoices-section">
          <h2>Attachments</h2>
          <input type="file" onChange={handleUpload} />
          <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th className="row-num">#</th>
                <th>File</th>
                <th>Uploaded</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv, idx) => (
                <tr key={inv.id}>
                  <td className="row-num">{idx + 1}</td>
                  <td>
                    <a href={`/api/invoices/${inv.id}/download`}>{inv.fileName}</a>
                  </td>
                  <td>{new Date(inv.uploadedAt).toLocaleString()}</td>
                  <td>
                    <button className="link-button danger" onClick={() => handleDeleteInvoice(inv.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {pickerOpen && (
        <Modal title="Create invoice" onClose={() => setPickerOpen(false)}>
          <p className="muted">Select which completed, not-yet-invoiced events this invoice should cover.</p>
          {eligibleEvents.map((e) => (
            <label key={e.id} className="toggle-row">
              <input type="checkbox" checked={pickerSelection.includes(e.id)} onChange={() => togglePicked(e.id)} />
              {e.name} ({e.date}) — ₪{e.priceExclVat.toFixed(2)}
            </label>
          ))}
          {pickerError && <div className="error-text">{pickerError}</div>}
          <div className="modal-footer">
            <button type="button" onClick={createInvoice} disabled={pickerSaving || pickerSelection.length === 0}>
              {pickerSaving ? "Creating…" : "Create invoice"}
            </button>
            <button type="button" className="link-button" onClick={() => setPickerOpen(false)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
