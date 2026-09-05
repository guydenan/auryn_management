import { Hono } from "hono";
import { eq, and, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { orders, events, customers, eventContent, billingInvoices } from "../../db/schema";
import { createInvoiceForOrder, type CreatedDocument } from "../integrations/greenInvoice";
import type { AppEnv } from "../types";

const app = new Hono<AppEnv>();

const createSchema = z.object({
  eventIds: z.array(z.number()).min(1),
});

/** Best-effort: fetches the Green Invoice PDF and stores our own copy in R2. Never throws — invoice creation must succeed even if this fails. */
async function storeDocumentCopy(bucket: R2Bucket, orderId: number, invoiceId: number, doc: CreatedDocument): Promise<string | null> {
  const sourceUrl = doc.url.he ?? doc.url.origin;
  if (!sourceUrl) return null;
  try {
    const res = await fetch(sourceUrl);
    if (!res.ok) throw new Error(`fetch failed (${res.status})`);
    const key = `billing-invoices/${orderId}/${invoiceId}-${doc.documentId}.pdf`;
    await bucket.put(key, await res.arrayBuffer(), {
      httpMetadata: { contentType: res.headers.get("content-type") || "application/pdf" },
    });
    return key;
  } catch (err) {
    console.error("Failed to store Green Invoice PDF copy in R2:", err);
    return null;
  }
}

app.post("/orders/:orderId/billing-invoices", async (c) => {
  const orderId = Number(c.req.param("orderId"));
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const db = getDb(c.env.DB);

  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return c.json({ error: "Order not found" }, 404);

  const [customer] = await db.select().from(customers).where(eq(customers.id, order.customerId)).limit(1);
  if (!customer) return c.json({ error: "Customer not found" }, 404);

  const selectedEvents = await db
    .select({
      id: events.id,
      orderId: events.orderId,
      status: events.status,
      billingInvoiceId: events.billingInvoiceId,
      contentName: eventContent.name,
      date: events.date,
      priceExclVat: events.priceExclVat,
    })
    .from(events)
    .leftJoin(eventContent, eq(events.contentId, eventContent.id))
    .where(and(eq(events.orderId, orderId), inArray(events.id, parsed.data.eventIds)));

  if (selectedEvents.length !== parsed.data.eventIds.length) {
    return c.json({ error: "One or more events do not belong to this order" }, 400);
  }
  if (selectedEvents.some((e) => e.status !== "Complete" || e.billingInvoiceId)) {
    return c.json({ error: "All selected events must be Complete and not already invoiced" }, 400);
  }

  let doc;
  try {
    doc = await createInvoiceForOrder(c.env, {
      customer,
      events: selectedEvents.map((e) => ({ contentName: e.contentName ?? "", date: e.date, priceExclVat: e.priceExclVat })),
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }

  const [invoice] = await db
    .insert(billingInvoices)
    .values({
      orderId,
      greenInvoiceDocumentId: doc.documentId,
      greenInvoiceDocumentUrl: doc.url.he ?? doc.url.origin,
      status: "Sent",
    })
    .returning();

  const r2Key = await storeDocumentCopy(c.env.INVOICES_BUCKET, orderId, invoice.id, doc);
  const finalInvoice = r2Key
    ? (await db.update(billingInvoices).set({ r2Key }).where(eq(billingInvoices.id, invoice.id)).returning())[0]
    : invoice;

  await db
    .update(events)
    .set({ billingInvoiceId: invoice.id, status: "Invoice Sent" })
    .where(
      inArray(
        events.id,
        selectedEvents.map((e) => e.id)
      )
    );

  return c.json(finalInvoice, 201);
});

app.get("/billing-invoices/:id/download", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);
  const [invoice] = await db.select().from(billingInvoices).where(eq(billingInvoices.id, id)).limit(1);
  if (!invoice) return c.json({ error: "Not found" }, 404);

  if (invoice.r2Key) {
    const object = await c.env.INVOICES_BUCKET.get(invoice.r2Key);
    if (object) {
      return new Response(object.body, {
        headers: {
          "Content-Type": object.httpMetadata?.contentType || "application/pdf",
          "Content-Disposition": `attachment; filename="invoice-${invoice.greenInvoiceDocumentId}.pdf"`,
        },
      });
    }
  }

  if (invoice.greenInvoiceDocumentUrl) {
    return c.redirect(invoice.greenInvoiceDocumentUrl, 302);
  }

  return c.json({ error: "Document file not available" }, 404);
});

app.post("/billing-invoices/:id/mark-paid", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb(c.env.DB);

  const [invoice] = await db.select().from(billingInvoices).where(eq(billingInvoices.id, id)).limit(1);
  if (!invoice) return c.json({ error: "Not found" }, 404);
  if (invoice.status === "Paid") return c.json({ error: "Already marked paid" }, 400);

  const [updated] = await db
    .update(billingInvoices)
    .set({ status: "Paid", paidAt: new Date().toISOString() })
    .where(eq(billingInvoices.id, id))
    .returning();

  await db.update(events).set({ status: "Payment Received" }).where(eq(events.billingInvoiceId, id));

  return c.json(updated);
});

export default app;
