import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { users, USER_ROLES } from "../../db/schema";
import { hashPassword } from "../lib/password";
import { requireAdmin } from "../middleware/auth";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

app.use("*", requireAdmin);

app.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, createdAt: users.createdAt })
    .from(users);
  return c.json(rows);
});

const createSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8),
  role: z.enum(USER_ROLES),
});

app.post("/", async (c) => {
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const db = getDb(c.env.DB);
  const passwordHash = await hashPassword(parsed.data.password);
  try {
    const [user] = await db
      .insert(users)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        passwordHash,
        role: parsed.data.role,
      })
      .returning();
    return c.json(user, 201);
  } catch {
    return c.json({ error: "Email already in use" }, 409);
  }
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  password: z.string().min(8).optional(),
  role: z.enum(USER_ROLES).optional(),
});

app.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const parsed = updateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const { password, ...rest } = parsed.data;
  const db = getDb(c.env.DB);
  const values: Record<string, unknown> = { ...rest, updatedAt: new Date().toISOString() };
  if (password) values.passwordHash = await hashPassword(password);

  const [user] = await db.update(users).set(values).where(eq(users.id, id)).returning();
  if (!user) return c.json({ error: "Not found" }, 404);
  return c.json(user);
});

app.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const currentUser = c.get("user")!;
  if (currentUser.id === id) return c.json({ error: "Cannot delete your own account" }, 400);

  const db = getDb(c.env.DB);
  await db.delete(users).where(eq(users.id, id));
  return c.json({ ok: true });
});

export default app;
