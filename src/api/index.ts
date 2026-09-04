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
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", attachUser);

app.route("/auth", auth);

app.use("*", requireAuth);

app.route("/users", users);
app.route("/customers", customers);
app.route("/contacts", contacts);
app.route("/event-content", eventContent);
app.route("/orders", orders);
app.route("/events", events);
app.route("/", invoices);

export default app;
