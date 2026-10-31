import { Hono } from "hono";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { events, orders, customers, eventContent, EVENT_STATUSES, EVENT_TYPES } from "../../db/schema";
import { MANUALLY_SETTABLE_EVENT_STATUSES } from "../../shared/constants";
import { toInclVat } from "../lib/vat";
import { syncEventCalendarLinks, retryEventCalendarLinks, deleteEventCalendarLinks } from "../lib/calendarSync";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

app.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select({
      id: events.id,
      orderId: events.orderId,
      orderName: orders.name,
      customerId: orders.customerId,
      customerName: customers.displayName,
      customerCommissionRate: customers.commissionRate,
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
    .innerJoin(orders, eq(events.orderId, orders.id))
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .leftJoin(eventContent, eq(events.contentId, eventContent.id))
    .orderBy(sql`${events.date} DESC, ${events.time} DESC`);
  return c.json(rows);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  status: z.enum(EVENT_STATUSES).optional(),
  notes: z.string().optional().nullable(),
  date: z.string().min(1).optional(),
  time: z.string().min(1).optional(),
  transportMinutes: z.number().nonnegative().optional(),
  eventType: z.enum(EVENT_TYPES).optional(),
  contentId: z.number().optional(),
  durationMinutes: z.number().positive().optional(),
  venue: z.string().optional().nullable(),
  priceExclVat: z.number().nonnegative().optional(),
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const db = getDb(c.env.DB);
  const [before] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!before) return c.json({ error: "Not found" }, 404);

  if (parsed.data.status !== undefined) {
    if (!(MANUALLY_SETTABLE_EVENT_STATUSES as readonly string[]).includes(parsed.data.status)) {
      return c.json({ error: "This status can only be set automatically" }, 400);
    }
    if (parsed.data.status === "Canceled" && before.billingInvoiceId) {
      return c.json({ error: "Cannot cancel an event that has already been invoiced" }, 400);
    }
  }

  const values: Record<string, unknown> = { ...parsed.data, updatedAt: new Date().toISOString() };
  if (parsed.data.priceExclVat !== undefined) {
    values.priceInclVat = toInclVat(parsed.data.priceExclVat);
  }

  const [event] = await db.update(events).set(values).where(eq(events.id, id)).returning();

  await syncEventCalendarLinks(c.env, db, before, event);

  return c.json(event);
});

app.post("/:id/calendar-sync", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!event) return c.json({ error: "Not found" }, 404);

  const calendarSyncError = await retryEventCalendarLinks(c.env, db, event);
  return c.json({ calendarSyncError });
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);

  const [existing] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!existing) return c.json({ error: "Not found" }, 404);
  if (existing.billingInvoiceId) return c.json({ error: "Cannot delete an event that has already been invoiced" }, 400);

  const [event] = await db.delete(events).where(eq(events.id, id)).returning();

  if (event) {
    await deleteEventCalendarLinks(c.env, event);
  }

  return c.json({ ok: true });
});

export default app;
