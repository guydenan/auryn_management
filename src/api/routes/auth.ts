import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { sessions, users } from "../../db/schema";
import { hashPassword, verifyPassword } from "../lib/password";
import { generateSessionToken, hashToken, SESSION_COOKIE, SESSION_TTL_MS } from "../lib/session";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

async function createSession(db: ReturnType<typeof getDb>, userId: number) {
  const token = generateSessionToken();
  const tokenHash = await hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await db.insert(sessions).values({ userId, tokenHash, expiresAt });
  return { token, expiresAt };
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.post("/login", async (c) => {
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid input" }, 400);

  const db = getDb(c.env.DB);
  const [user] = await db.select().from(users).where(eq(users.email, parsed.data.email)).limit(1);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  const { token, expiresAt } = await createSession(db, user.id);
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: c.req.url.startsWith("https://"),
    sameSite: "Lax",
    path: "/",
    expires: new Date(expiresAt),
  });
  return c.json({ id: user.id, name: user.name, email: user.email, role: user.role });
});

app.post("/logout", async (c) => {
  const db = getDb(c.env.DB);
  const token = c.req.header("cookie");
  if (token) {
    const match = /session=([^;]+)/.exec(token);
    if (match) {
      const tokenHash = await hashToken(match[1]);
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    }
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

app.get("/me", async (c) => {
  return c.json({ user: c.get("user") });
});

app.get("/setup-status", async (c) => {
  const db = getDb(c.env.DB);
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(users);
  return c.json({ needsSetup: count === 0 });
});

const bootstrapSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8),
});

app.post("/bootstrap-admin", async (c) => {
  const db = getDb(c.env.DB);
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(users);
  if (count > 0) return c.json({ error: "Setup already completed" }, 403);

  const parsed = bootstrapSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid input" }, 400);

  const passwordHash = await hashPassword(parsed.data.password);
  const [user] = await db
    .insert(users)
    .values({
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      passwordHash,
      role: "admin",
    })
    .returning();

  const { token, expiresAt } = await createSession(db, user.id);
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: c.req.url.startsWith("https://"),
    sameSite: "Lax",
    path: "/",
    expires: new Date(expiresAt),
  });
  return c.json({ id: user.id, name: user.name, email: user.email, role: user.role });
});

export default app;
