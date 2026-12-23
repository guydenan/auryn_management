import { Hono } from "hono";
import { eq, sql, and, or, notInArray, inArray, ne, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { orders, events, customers, eventContent, invoices, billingInvoices, ORDER_STATUSES, ORDER_SOURCES, EVENT_TYPES } from "../../db/schema";
import type { OrderStatus, EventStatus } from "../../shared/constants";
import { toInclVat } from "../lib/vat";
import { createEventCalendarLinks, syncEventCalendarLinks, deleteEventCalendarLinks, retryEventCalendarLinks } from "../lib/calendarSync";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

const ORDER_AGGREGATES = sql<number>`(SELECT COUNT(*) FROM events e WHERE e.order_id = orders.id AND e.status != 'Canceled')`.as(
  "number_of_events"
);
const TOTAL_EXCL = sql<number>`(SELECT COALESCE(SUM(e.price_excl_vat), 0) FROM events e WHERE e.order_id = orders.id AND e.status != 'Canceled')`.as(
  "total_excl_vat"
);
const TOTAL_INCL = sql<number>`(SELECT COALESCE(SUM(e.price_incl_vat), 0) FROM events e WHERE e.order_id = orders.id AND e.status != 'Canceled')`.as(
  "total_incl_vat"
);
const NEXT_EVENT_DATE = sql<
  string | null
>`(SELECT MIN(e.date) FROM events e WHERE e.order_id = orders.id AND e.status != 'Canceled' AND e.date >= date('now'))`.as("next_event_date");
/** The order's next upcoming event date, or, if it has none, its most recent past one. Canceled events are ignored. */
const NEAREST_EVENT_DATE = sql<string | null>`COALESCE(
  (SELECT MIN(e.date) FROM events e WHERE e.order_id = orders.id AND e.status != 'Canceled' AND e.date >= date('now')),
  (SELECT MAX(e.date) FROM events e WHERE e.order_id = orders.id AND e.status != 'Canceled')
)`.as("nearest_event_date");

/** Initial status for a newly-created event, based on its parent order's current status. */
function initialEventStatus(orderStatus: OrderStatus): EventStatus {
  if (orderStatus === "Canceled") return "Canceled";
  return orderStatus === "Invited" ? "Invited" : "Lead";
}

/** Summarizes an order's non-canceled event statuses: per-status counts, and whether every one is Payment Received. */
function summarizeEventStatuses(rows: { status: EventStatus; cnt: number }[]) {
  const eventStatusCounts: Partial<Record<EventStatus, number>> = {};
  let total = 0;
  for (const r of rows) {
    eventStatusCounts[r.status] = (eventStatusCounts[r.status] ?? 0) + r.cnt;
    total += r.cnt;
  }
  const billingComplete = total > 0 && rows.every((r) => r.status === "Payment Received");
  return { eventStatusCounts, billingComplete };
}

app.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select({
      id: orders.id,
      customerId: orders.customerId,
      customerName: customers.displayName,
      name: orders.name,
      status: orders.status,
      notes: orders.notes,
      source: orders.source,
      createdAt: orders.createdAt,
      numberOfEvents: ORDER_AGGREGATES,
      totalExclVat: TOTAL_EXCL,
      totalInclVat: TOTAL_INCL,
      nextEventDate: NEXT_EVENT_DATE,
      nearestEventDate: NEAREST_EVENT_DATE,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .orderBy(sql`orders.created_at DESC`);

  const orderIds = rows.map((r) => r.id);
  const statusCounts =
    orderIds.length > 0
      ? await db
          .select({ orderId: events.orderId, status: events.status, cnt: sql<number>`COUNT(*)`.as("cnt") })
          .from(events)
          .where(and(inArray(events.orderId, orderIds), ne(events.status, "Canceled")))
          .groupBy(events.orderId, events.status)
      : [];

  const countsByOrder = new Map<number, { status: EventStatus; cnt: number }[]>();
  for (const row of statusCounts) {
    const list = countsByOrder.get(row.orderId) ?? [];
    list.push({ status: row.status, cnt: row.cnt });
    countsByOrder.set(row.orderId, list);
  }

  const result = rows.map((r) => ({ ...r, ...summarizeEventStatuses(countsByOrder.get(r.id) ?? []) }));
  return c.json(result);
});

const eventInputSchema = z.object({
  id: z.number().optional(),
  name: z.string().min(1),
  notes: z.string().optional().nullable(),
  date: z.string().min(1),
  time: z.string().min(1),
  transportMinutes: z.number().nonnegative(),
  eventType: z.enum(EVENT_TYPES),
  contentId: z.number().int().positive("Content is required"),
  durationMinutes: z.number().positive(),
  venue: z.string().optional().nullable(),
  priceExclVat: z.number().nonnegative(),
});

const orderInputSchema = z.object({
  customerId: z.number().int().positive("Customer is required"),
  name: z.string().min(1),
  status: z.enum(ORDER_STATUSES).default("Lead"),
  notes: z.string().optional().nullable(),
  source: z.enum(ORDER_SOURCES),
  contactName: z.string().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  contactEmail: z.string().optional().nullable(),
  events: z.array(eventInputSchema).default([]),
});

app.post("/", async (c) => {
  const parsed = orderInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { events: eventInputs, ...orderData } = parsed.data;

  const db = getDb(c.env.DB);
  const [order] = await db.insert(orders).values(orderData).returning();
  const newEventStatus = initialEventStatus(order.status);

  for (const ev of eventInputs) {
    const [inserted] = await db
      .insert(events)
      .values({
        orderId: order.id,
        name: ev.name,
        status: newEventStatus,
        notes: ev.notes,
        date: ev.date,
        time: ev.time,
        transportMinutes: ev.transportMinutes,
        eventType: ev.eventType,
        contentId: ev.contentId,
        durationMinutes: ev.durationMinutes,
        venue: ev.venue,
        priceExclVat: ev.priceExclVat,
        priceInclVat: toInclVat(ev.priceExclVat),
      })
      .returning();
    await createEventCalendarLinks(c.env, db, inserted);
  }

  return c.json({ id: order.id }, 201);
});

async function loadOrderDetail(db: ReturnType<typeof getDb>, id: number) {
  const [order] = await db
    .select({
      id: orders.id,
      customerId: orders.customerId,
      name: orders.name,
      status: orders.status,
      notes: orders.notes,
      source: orders.source,
      contactName: orders.contactName,
      contactPhone: orders.contactPhone,
      contactEmail: orders.contactEmail,
      createdAt: orders.createdAt,
      numberOfEvents: ORDER_AGGREGATES,
      totalExclVat: TOTAL_EXCL,
      totalInclVat: TOTAL_INCL,
    })
    .from(orders)
    .where(eq(orders.id, id))
    .limit(1);
  if (!order) return null;

  const [customer] = await db.select().from(customers).where(eq(customers.id, order.customerId)).limit(1);

  const orderEvents = await db
    .select({
      id: events.id,
      orderId: events.orderId,
      name: events.name,
      status: events.status,
      notes: events.notes,
      date: events.date,
      time: events.time,
      transportMinutes: events.transportMinutes,
      eventType: events.eventType,
      contentId: events.contentId,
      contentName: eventContent.name,
      contentLanguage: eventContent.language,
      durationMinutes: events.durationMinutes,
      venue: events.venue,
      priceExclVat: events.priceExclVat,
      priceInclVat: events.priceInclVat,
      billingInvoiceId: events.billingInvoiceId,
      calendarSyncError: events.calendarSyncError,
    })
    .from(events)
    .leftJoin(eventContent, eq(events.contentId, eventContent.id))
    .where(eq(events.orderId, id))
    .orderBy(events.date);

  const { eventStatusCounts, billingComplete } = summarizeEventStatuses(
    orderEvents.filter((e) => e.status !== "Canceled").map((e) => ({ status: e.status, cnt: 1 }))
  );

  const orderInvoices = await db.select().from(invoices).where(eq(invoices.orderId, id)).orderBy(sql`uploaded_at DESC`);

  const orderBillingInvoices = await db
    .select()
    .from(billingInvoices)
    .where(eq(billingInvoices.orderId, id))
    .orderBy(sql`created_at DESC`);
  const billingInvoicesWithEvents = orderBillingInvoices.map((inv) => ({
    ...inv,
    events: orderEvents.filter((e) => e.billingInvoiceId === inv.id).map((e) => ({ id: e.id, name: e.name, date: e.date })),
  }));

  return {
    ...order,
    eventStatusCounts,
    billingComplete,
    customer,
    events: orderEvents,
    invoices: orderInvoices,
    billingInvoices: billingInvoicesWithEvents,
  };
}

app.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const detail = await loadOrderDetail(db, id);
  if (!detail) return c.json({ error: "Not found" }, 404);
  return c.json(detail);
});

const orderUpdateSchema = orderInputSchema.partial().extend({
  events: z.array(eventInputSchema).optional(),
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = orderUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { events: eventInputs, ...orderData } = parsed.data;

  const db = getDb(c.env.DB);

  if (orderData.status === "Canceled") {
    const [blocker] = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.orderId, id), or(eq(events.status, "Complete"), eq(events.status, "Invoice Sent"), eq(events.status, "Payment Received"))))
      .limit(1);
    if (blocker) return c.json({ error: "Cannot cancel an order that has an event already marked Complete or later" }, 400);
  }

  const [before] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!before) return c.json({ error: "Not found" }, 404);

  const [order] = await db
    .update(orders)
    .set({ ...orderData, updatedAt: new Date().toISOString() })
    .where(eq(orders.id, id))
    .returning();

  if (before.status === "Lead" && order.status === "Invited") {
    await db.update(events).set({ status: "Invited" }).where(and(eq(events.orderId, id), eq(events.status, "Lead")));
  }

  if (eventInputs) {
    const keepIds = eventInputs.filter((e) => e.id).map((e) => e.id!) as number[];
    const doomed =
      keepIds.length > 0
        ? await db.select().from(events).where(and(eq(events.orderId, id), notInArray(events.id, keepIds)))
        : await db.select().from(events).where(eq(events.orderId, id));

    if (doomed.some((e) => e.billingInvoiceId)) {
      return c.json({ error: "Cannot remove an event that has already been invoiced" }, 400);
    }

    const removed =
      keepIds.length > 0
        ? await db.delete(events).where(and(eq(events.orderId, id), notInArray(events.id, keepIds))).returning()
        : await db.delete(events).where(eq(events.orderId, id)).returning();

    for (const r of removed) {
      await deleteEventCalendarLinks(c.env, r);
    }

    const newEventStatus = initialEventStatus(order.status);

    for (const ev of eventInputs) {
      if (ev.id) {
        const values = {
          name: ev.name,
          notes: ev.notes,
          date: ev.date,
          time: ev.time,
          transportMinutes: ev.transportMinutes,
          eventType: ev.eventType,
          contentId: ev.contentId,
          durationMinutes: ev.durationMinutes,
          venue: ev.venue,
          priceExclVat: ev.priceExclVat,
          priceInclVat: toInclVat(ev.priceExclVat),
          updatedAt: new Date().toISOString(),
        };
        const [before2] = await db.select().from(events).where(eq(events.id, ev.id)).limit(1);
        const [updated] = await db.update(events).set(values).where(eq(events.id, ev.id)).returning();
        if (before2 && updated) {
          await syncEventCalendarLinks(c.env, db, before2, updated);
        }
      } else {
        const values = {
          orderId: id,
          name: ev.name,
          status: newEventStatus,
          notes: ev.notes,
          date: ev.date,
          time: ev.time,
          transportMinutes: ev.transportMinutes,
          eventType: ev.eventType,
          contentId: ev.contentId,
          durationMinutes: ev.durationMinutes,
          venue: ev.venue,
          priceExclVat: ev.priceExclVat,
          priceInclVat: toInclVat(ev.priceExclVat),
        };
        const [inserted] = await db.insert(events).values(values).returning();
        await createEventCalendarLinks(c.env, db, inserted);
      }
    }
  }

  // A canceled order cancels its remaining events, which also takes them off the calendar.
  // (Canceling is refused above once any event is Complete or later, so only Lead/Invited ones are left.)
  // Saving an already-canceled order also cleans up entries left over from before this rule existed.
  if (order.status === "Canceled") {
    await db
      .update(events)
      .set({ status: "Canceled", updatedAt: new Date().toISOString() })
      .where(and(eq(events.orderId, id), ne(events.status, "Canceled")));
    const stillOnCalendar = await db
      .select()
      .from(events)
      .where(and(eq(events.orderId, id), or(isNotNull(events.calendarEventId), isNotNull(events.calendarTravelEventId))));
    for (const ev of stillOnCalendar) {
      await retryEventCalendarLinks(c.env, db, ev);
    }
  }

  const detail = await loadOrderDetail(db, id);
  return c.json(detail);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);

  const orderEvents = await db
    .select({ calendarEventId: events.calendarEventId, calendarTravelEventId: events.calendarTravelEventId })
    .from(events)
    .where(eq(events.orderId, id));
  await db.delete(orders).where(eq(orders.id, id));

  for (const e of orderEvents) {
    await deleteEventCalendarLinks(c.env, e);
  }

  return c.json({ ok: true });
});

export default app;
