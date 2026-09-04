import { Hono } from "hono";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { events, orders, customers, eventContent, STATUSES, EVENT_TYPES } from "../../db/schema";
import { toInclVat } from "../lib/vat";
import { updateCalendarEvent, deleteCalendarEvent } from "../integrations/calendar";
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
    .innerJoin(orders, eq(events.orderId, orders.id))
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .leftJoin(eventContent, eq(events.contentId, eventContent.id))
    .orderBy(sql`${events.date} DESC, ${events.time} DESC`);
  return c.json(rows);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  status: z.enum(STATUSES).optional(),
  notes: z.string().optional().nullable(),
  date: z.string().min(1).optional(),
  time: z.string().min(1).optional(),
  transportMinutes: z.number().nonnegative().optional(),
  eventType: z.enum(EVENT_TYPES).optional(),
  contentId: z.number().optional(),
  durationMinutes: z.number().positive().optional(),
  priceExclVat: z.number().nonnegative().optional(),
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const values: Record<string, unknown> = { ...parsed.data, updatedAt: new Date().toISOString() };
  if (parsed.data.priceExclVat !== undefined) {
    values.priceInclVat = toInclVat(parsed.data.priceExclVat);
  }

  const db = getDb(c.env.DB);
  const [event] = await db.update(events).set(values).where(eq(events.id, id)).returning();
  if (!event) return c.json({ error: "Not found" }, 404);

  try {
    await updateCalendarEvent(c.env, event.calendarEventId, event);
  } catch (err) {
    console.error("Calendar sync (update) failed:", err);
  }

  return c.json(event);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const [event] = await db.delete(events).where(eq(events.id, id)).returning();

  if (event) {
    try {
      await deleteCalendarEvent(c.env, event.calendarEventId);
    } catch (err) {
      console.error("Calendar sync (delete) failed:", err);
    }
  }

  return c.json({ ok: true });
});

export default app;
