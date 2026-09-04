import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { events, STATUSES, EVENT_TYPES } from "../../db/schema";
import { toInclVat } from "../lib/vat";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  status: z.enum(STATUSES).optional(),
  notes: z.string().optional(),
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
  return c.json(event);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  await db.delete(events).where(eq(events.id, id));
  return c.json({ ok: true });
});

export default app;
