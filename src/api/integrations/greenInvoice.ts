/**
 * Green Invoice / Morning integration.
 *
 * Implemented but NOT wired into anything yet — no route or order-status
 * trigger calls createInvoiceForOrder. Safe by construction either way: it
 * defaults to Green Invoice's SANDBOX environment and only ever hits
 * production if GREEN_INVOICE_PRODUCTION is explicitly set to "true".
 *
 * Requires Worker secrets: GREEN_INVOICE_API_KEY, GREEN_INVOICE_API_SECRET
 * (and, once ready to go live, the GREEN_INVOICE_PRODUCTION var/secret).
 *
 * Wire-up plan (once verified against sandbox): when an order's status is
 * set to "Send Invoice", call createInvoiceForOrder with the order's
 * customer + events, store the returned document id/url on the order, and
 * flip status to "Invoice Sent".
 */

import type { DocumentType } from "../../shared/constants";

/** Green Invoice / Morning API numeric document type codes, per the account's own numbering. */
export const GREEN_INVOICE_DOCUMENT_TYPE_CODES: Record<DocumentType, number> = {
  "הצעת מחיר": 10,
  "חשבונית מס": 305,
  "חשבונית מס-קבלה": 320,
};

/** Fixed top-level document description per type code. 320 (חשבונית מס-קבלה) isn't specified yet. */
const DOCUMENT_DESCRIPTIONS: Partial<Record<number, string>> = {
  10: "הצעת מחיר עבור אירוע",
  305: "חשבונית עבור אירוע",
};

type GreenInvoiceCreds = {
  GREEN_INVOICE_API_KEY?: string;
  GREEN_INVOICE_API_SECRET?: string;
  GREEN_INVOICE_PRODUCTION?: string;
};

const SANDBOX_BASE_URL = "https://sandbox.d.greeninvoice.co.il/api/v1";
const PRODUCTION_BASE_URL = "https://api.greeninvoice.co.il/api/v1";

function baseUrl(env: GreenInvoiceCreds): string {
  return env.GREEN_INVOICE_PRODUCTION === "true" ? PRODUCTION_BASE_URL : SANDBOX_BASE_URL;
}

async function getToken(env: GreenInvoiceCreds): Promise<string> {
  const { GREEN_INVOICE_API_KEY, GREEN_INVOICE_API_SECRET } = env;
  if (!GREEN_INVOICE_API_KEY || !GREEN_INVOICE_API_SECRET) {
    throw new Error("Green Invoice credentials are not configured");
  }

  const res = await fetch(`${baseUrl(env)}/account/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: GREEN_INVOICE_API_KEY, secret: GREEN_INVOICE_API_SECRET }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Green Invoice auth failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new Error("Green Invoice auth returned no token");
  return data.token;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function formatDdMmYyyy(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export type CustomerForInvoicing = {
  displayName: string;
  invoiceName?: string | null;
  taxId?: string | null;
  email: string;
  phone?: string | null;
  streetAddress?: string | null;
  city?: string | null;
  zip?: string | null;
  documentType?: DocumentType | null;
};

export type EventForInvoicing = {
  contentName: string;
  date: string;
  priceExclVat: number;
};

export type OrderForInvoicing = {
  customer: CustomerForInvoicing;
  events: EventForInvoicing[];
};

export type CreatedDocument = { documentId: string; url: string | null };

export async function createInvoiceForOrder(env: GreenInvoiceCreds, order: OrderForInvoicing): Promise<CreatedDocument> {
  if (!order.customer.documentType) {
    throw new Error("Customer has no document type set — cannot determine which Green Invoice document to create");
  }
  const type = GREEN_INVOICE_DOCUMENT_TYPE_CODES[order.customer.documentType];
  const description = DOCUMENT_DESCRIPTIONS[type];
  if (!description) {
    throw new Error(`Green Invoice document type ${type} (${order.customer.documentType}) is not specified yet`);
  }

  const token = await getToken(env);
  const date = todayIso();

  const payload = {
    description,
    type,
    date,
    dueDate: addDaysIso(date, 14),
    lang: "he",
    currency: "ILS",
    vatType: 0,
    rounding: true,
    signed: true,
    attachment: true,
    client: {
      name: order.customer.invoiceName || order.customer.displayName,
      emails: [order.customer.email],
      taxId: order.customer.taxId || "",
      address: order.customer.streetAddress || "",
      city: order.customer.city || "",
      zip: order.customer.zip || "",
      country: order.customer.streetAddress || order.customer.city || order.customer.zip ? "IL" : "",
      phone: order.customer.phone || "",
      self: false,
    },
    income: order.events.map((e) => ({
      description: `אירוע ${e.contentName} מתאריך ${formatDdMmYyyy(e.date)}`,
      quantity: "1",
      price: String(e.priceExclVat),
      currency: "ILS",
      vatType: 1,
    })),
  };

  const res = await fetch(`${baseUrl(env)}/documents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Green Invoice document create failed (${res.status}): ${body.slice(0, 300)}`);
  }

  const data = (await res.json()) as { id?: string; url?: { origin?: string } };
  if (!data.id) throw new Error("Green Invoice document create returned no id");
  return { documentId: data.id, url: data.url?.origin ?? null };
}
