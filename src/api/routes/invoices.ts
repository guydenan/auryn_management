import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { getDb } from "../../db";
import { invoices as invoicesTable } from "../../db/schema";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

app.post("/orders/:id/invoices", async (c) => {
  const orderId = Number(c.req.param("id"));
  const body = await c.req.parseBody();
  const file = body["file"];
  if (!(file instanceof File)) return c.json({ error: "file is required" }, 400);

  const key = `invoices/${orderId}/${crypto.randomUUID()}-${file.name}`;
  await c.env.INVOICES_BUCKET.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || "application/octet-stream" },
  });

  const user = c.get("user");
  const db = getDb(c.env.DB);
  const [invoice] = await db
    .insert(invoicesTable)
    .values({
      orderId,
      r2Key: key,
      fileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
      uploadedBy: user?.id,
    })
    .returning();
  return c.json(invoice, 201);
});

app.get("/invoices/:id/download", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const [invoice] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id)).limit(1);
  if (!invoice) return c.json({ error: "Not found" }, 404);

  const object = await c.env.INVOICES_BUCKET.get(invoice.r2Key);
  if (!object) return c.json({ error: "File missing in storage" }, 404);

  return new Response(object.body, {
    headers: {
      "Content-Type": invoice.contentType || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${invoice.fileName}"`,
    },
  });
});

app.delete("/invoices/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const [invoice] = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id)).limit(1);
  if (!invoice) return c.json({ error: "Not found" }, 404);

  await c.env.INVOICES_BUCKET.delete(invoice.r2Key);
  await db.delete(invoicesTable).where(eq(invoicesTable.id, id));
  return c.json({ ok: true });
});

export default app;
