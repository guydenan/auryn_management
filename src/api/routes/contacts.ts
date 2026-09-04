import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { contacts } from "../../db/schema";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const db = getDb(c.env.DB);
  const [contact] = await db
    .update(contacts)
    .set({ ...parsed.data, updatedAt: new Date().toISOString() })
    .where(eq(contacts.id, id))
    .returning();
  if (!contact) return c.json({ error: "Not found" }, 404);
  return c.json(contact);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  await db.delete(contacts).where(eq(contacts.id, id));
  return c.json({ ok: true });
});

export default app;
