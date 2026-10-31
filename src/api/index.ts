import { Hono } from "hono";
import { attachUser, requireAuth } from "./middleware/auth";
import auth from "./routes/auth";
import users from "./routes/users";
import customers from "./routes/customers";
import contacts from "./routes/contacts";
import eventContent from "./routes/eventContent";
import orders from "./routes/orders";
import events from "./routes/events";
import invoices from "./routes/invoices";
import billingInvoices from "./routes/billingInvoices";
import integrations from "./routes/integrations";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", attachUser);

// Logs every failed API call (visible in Cloudflare Workers Logs) with the
// error message the client got, so rejected saves can be diagnosed later.
// Request bodies are never logged — they can hold passwords and customer data.
app.use("*", async (c, next) => {
  await next();
  if (c.res.status < 400) return;
  let error: unknown = null;
  try {
    error = ((await c.res.clone().json()) as { error?: unknown }).error ?? null;
  } catch {
    // non-JSON error body
  }
  console.warn(
    JSON.stringify({ msg: "api_error", method: c.req.method, path: c.req.path, status: c.res.status, userId: c.get("user")?.id ?? null, error })
  );
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({ msg: "api_exception", method: c.req.method, path: c.req.path, userId: c.get("user")?.id ?? null, error: err.message, stack: err.stack })
  );
  return c.json({ error: "Internal server error" }, 500);
});

app.route("/auth", auth);

app.use("*", requireAuth);

app.route("/users", users);
app.route("/customers", customers);
app.route("/contacts", contacts);
app.route("/event-content", eventContent);
app.route("/orders", orders);
app.route("/events", events);
app.route("/", invoices);
app.route("/", billingInvoices);
app.route("/integrations", integrations);

export default app;
