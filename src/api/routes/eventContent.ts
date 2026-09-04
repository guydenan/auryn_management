import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { eventContent, LANGUAGES } from "../../db/schema";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

app.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db.select().from(eventContent).orderBy(eventContent.name);
  return c.json(rows);
});

const schema = z.object({
  name: z.string().min(1),
  language: z.enum(LANGUAGES),
});

app.post("/", async (c) => {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const db = getDb(c.env.DB);
  const [row] = await db.insert(eventContent).values(parsed.data).returning();
  return c.json(row, 201);
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = schema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const db = getDb(c.env.DB);
  const [row] = await db.update(eventContent).set(parsed.data).where(eq(eventContent.id, id)).returning();
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json(row);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  await db.delete(eventContent).where(eq(eventContent.id, id));
  return c.json({ ok: true });
});

export default app;
