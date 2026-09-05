import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { customers, contacts, CUSTOMER_TYPES, DOCUMENT_TYPES } from "../../db/schema";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

app.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db.select().from(customers).orderBy(customers.displayName);
  return c.json(rows);
});

const customerSchema = z.object({
  displayName: z.string().min(1),
  invoiceName: z.string().optional().nullable(),
  taxId: z.string().optional().nullable(),
  type: z.enum(CUSTOMER_TYPES),
  documentType: z.enum(DOCUMENT_TYPES).optional().nullable(),
  streetAddress: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  zip: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email(),
  commissionRate: z.number().optional().nullable(),
});

app.post("/", async (c) => {
  const parsed = customerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const db = getDb(c.env.DB);
  const [customer] = await db.insert(customers).values(parsed.data).returning();
  return c.json(customer, 201);
});

app.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const [customer] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!customer) return c.json({ error: "Not found" }, 404);
  const customerContacts = await db.select().from(contacts).where(eq(contacts.customerId, id));
  return c.json({ ...customer, contacts: customerContacts });
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = customerSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const db = getDb(c.env.DB);
  const [customer] = await db
    .update(customers)
    .set({ ...parsed.data, updatedAt: new Date().toISOString() })
    .where(eq(customers.id, id))
    .returning();
  if (!customer) return c.json({ error: "Not found" }, 404);
  return c.json(customer);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  await db.delete(customers).where(eq(customers.id, id));
  return c.json({ ok: true });
});

const contactSchema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  email: z.string().email().optional(),
});

app.post("/:id/contacts", async (c) => {
  const customerId = Number(c.req.param("id"));
  const parsed = contactSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const db = getDb(c.env.DB);
  const [contact] = await db.insert(contacts).values({ ...parsed.data, customerId }).returning();
  return c.json(contact, 201);
});

export default app;
