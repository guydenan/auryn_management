import { Hono } from "hono";
import { eq, sql, and, notInArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { orders, events, customers, eventContent, invoices, STATUSES, ORDER_SOURCES, EVENT_TYPES } from "../../db/schema";
import { toInclVat } from "../lib/vat";
import { createCalendarEvent, updateCalendarEvent, deleteCalendarEvent } from "../integrations/calendar";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

async function createLinkedCalendarEvent(
  env: AppEnv["Bindings"],
  db: ReturnType<typeof getDb>,
  event: { id: number; name: string; date: string; time: string; durationMinutes: number; notes: string | null }
) {
  try {
    const calendarEventId = await createCalendarEvent(env, event);
    await db.update(events).set({ calendarEventId }).where(eq(events.id, event.id));
  } catch (err) {
    console.error("Calendar sync (create) failed:", err);
  }
}

const ORDER_AGGREGATES = sql<number>`(SELECT COUNT(*) FROM events e WHERE e.order_id = orders.id)`.as("number_of_events");
const TOTAL_EXCL = sql<number>`(SELECT COALESCE(SUM(e.price_excl_vat), 0) FROM events e WHERE e.order_id = orders.id)`.as("total_excl_vat");
const TOTAL_INCL = sql<number>`(SELECT COALESCE(SUM(e.price_incl_vat), 0) FROM events e WHERE e.order_id = orders.id)`.as("total_incl_vat");
const NEXT_EVENT_DATE = sql<
  string | null
>`(SELECT MIN(e.date) FROM events e WHERE e.order_id = orders.id AND e.date >= date('now'))`.as("next_event_date");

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
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .orderBy(sql`orders.created_at DESC`);
  return c.json(rows);
});

const eventInputSchema = z.object({
  id: z.number().optional(),
  name: z.string().min(1),
  status: z.enum(STATUSES).default("Lead"),
  notes: z.string().optional().nullable(),
  date: z.string().min(1),
  time: z.string().min(1),
  transportMinutes: z.number().nonnegative(),
  eventType: z.enum(EVENT_TYPES),
  contentId: z.number(),
  durationMinutes: z.number().positive(),
  priceExclVat: z.number().nonnegative(),
});

const orderInputSchema = z.object({
  customerId: z.number(),
  name: z.string().min(1),
  status: z.enum(STATUSES).default("Lead"),
  notes: z.string().optional().nullable(),
  source: z.enum(ORDER_SOURCES),
  events: z.array(eventInputSchema).default([]),
});

app.post("/", async (c) => {
  const parsed = orderInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { events: eventInputs, ...orderData } = parsed.data;

  const db = getDb(c.env.DB);
  const [order] = await db.insert(orders).values(orderData).returning();

  for (const ev of eventInputs) {
    const [inserted] = await db
      .insert(events)
      .values({
        orderId: order.id,
        name: ev.name,
        status: ev.status,
        notes: ev.notes,
        date: ev.date,
        time: ev.time,
        transportMinutes: ev.transportMinutes,
        eventType: ev.eventType,
        contentId: ev.contentId,
        durationMinutes: ev.durationMinutes,
        priceExclVat: ev.priceExclVat,
        priceInclVat: toInclVat(ev.priceExclVat),
      })
      .returning();
    await createLinkedCalendarEvent(c.env, db, inserted);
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
      priceExclVat: events.priceExclVat,
      priceInclVat: events.priceInclVat,
    })
    .from(events)
    .leftJoin(eventContent, eq(events.contentId, eventContent.id))
    .where(eq(events.orderId, id))
    .orderBy(events.date);

  const orderInvoices = await db.select().from(invoices).where(eq(invoices.orderId, id)).orderBy(sql`uploaded_at DESC`);

  return { ...order, customer, events: orderEvents, invoices: orderInvoices };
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
  const [order] = await db
    .update(orders)
    .set({ ...orderData, updatedAt: new Date().toISOString() })
    .where(eq(orders.id, id))
    .returning();
  if (!order) return c.json({ error: "Not found" }, 404);

  if (eventInputs) {
    const keepIds = eventInputs.filter((e) => e.id).map((e) => e.id!) as number[];
    const removed =
      keepIds.length > 0
        ? await db.delete(events).where(and(eq(events.orderId, id), notInArray(events.id, keepIds))).returning()
        : await db.delete(events).where(eq(events.orderId, id)).returning();

    for (const r of removed) {
      try {
        await deleteCalendarEvent(c.env, r.calendarEventId);
      } catch (err) {
        console.error("Calendar sync (delete) failed:", err);
      }
    }

    for (const ev of eventInputs) {
      const values = {
        orderId: id,
        name: ev.name,
        status: ev.status,
        notes: ev.notes,
        date: ev.date,
        time: ev.time,
        transportMinutes: ev.transportMinutes,
        eventType: ev.eventType,
        contentId: ev.contentId,
        durationMinutes: ev.durationMinutes,
        priceExclVat: ev.priceExclVat,
        priceInclVat: toInclVat(ev.priceExclVat),
        updatedAt: new Date().toISOString(),
      };
      if (ev.id) {
        const [updated] = await db.update(events).set(values).where(eq(events.id, ev.id)).returning();
        if (updated) {
          try {
            await updateCalendarEvent(c.env, updated.calendarEventId, updated);
          } catch (err) {
            console.error("Calendar sync (update) failed:", err);
          }
        }
      } else {
        const [inserted] = await db.insert(events).values(values).returning();
        await createLinkedCalendarEvent(c.env, db, inserted);
      }
    }
  }

  const detail = await loadOrderDetail(db, id);
  return c.json(detail);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);

  const orderEvents = await db.select({ calendarEventId: events.calendarEventId }).from(events).where(eq(events.orderId, id));
  await db.delete(orders).where(eq(orders.id, id));

  for (const e of orderEvents) {
    try {
      await deleteCalendarEvent(c.env, e.calendarEventId);
    } catch (err) {
      console.error("Calendar sync (delete) failed:", err);
    }
  }

  return c.json({ ok: true });
});

export default app;
