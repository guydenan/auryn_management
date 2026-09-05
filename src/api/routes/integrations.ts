import { Hono } from "hono";
import { requireAdmin } from "../middleware/auth";
import { getAccessToken, createTestDocument } from "../integrations/greenInvoice";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

app.use("*", requireAdmin);

// Temporary: verifies only that we can obtain a Morning/Green Invoice access
// token with the configured credentials. Never returns the token itself.
app.post("/green-invoice/test-token", async (c) => {
  try {
    const { expiresIn, tokenType } = await getAccessToken(c.env);
    return c.json({ ok: true, tokenType: tokenType ?? null, expiresIn: expiresIn ?? null });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

// Temporary: creates a type-10 (price quote) test document against a test
// client email, to verify the /documents endpoint and payload shape before
// wiring the real per-customer flow live.
app.post("/green-invoice/test-document", async (c) => {
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: undefined }));
  if (!email) return c.json({ ok: false, error: "email is required" }, 400);
  try {
    const doc = await createTestDocument(c.env, email);
    return c.json({ ok: true, ...doc });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

export default app;
