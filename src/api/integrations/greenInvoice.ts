/**
 * Green Invoice / Morning integration.
 *
 * Implemented but NOT wired into anything yet — no route or order-status
 * trigger calls createInvoiceForOrder for real. Verified end-to-end against
 * the real APIs using type 10 (price quote) test documents.
 *
 * Requires Worker secrets: GREEN_INVOICE_GRANT_TYPE, GREEN_INVOICE_CLIENT_ID,
 * GREEN_INVOICE_CLIENT_SECRET.
 *
 * Wire-up plan (once verified): when an order's status is set to "Send
 * Invoice", call createInvoiceForOrder with the order's customer + events,
 * store the returned document id/url on the order, and flip status to
 * "Invoice Sent".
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
  GREEN_INVOICE_GRANT_TYPE?: string;
  GREEN_INVOICE_CLIENT_ID?: string;
  GREEN_INVOICE_CLIENT_SECRET?: string;
};

const MORNING_TOKEN_URL = "https://api.morning.co/idp/v1/oauth/token";
const GREEN_INVOICE_DOCUMENTS_URL = "https://api.greeninvoice.co.il/api/v1/documents";

export type AccessToken = { accessToken: string; expiresIn?: number; tokenType?: string };

export async function getAccessToken(env: GreenInvoiceCreds): Promise<AccessToken> {
  const { GREEN_INVOICE_GRANT_TYPE, GREEN_INVOICE_CLIENT_ID, GREEN_INVOICE_CLIENT_SECRET } = env;
  if (!GREEN_INVOICE_GRANT_TYPE || !GREEN_INVOICE_CLIENT_ID || !GREEN_INVOICE_CLIENT_SECRET) {
    throw new Error("Green Invoice / Morning credentials are not configured");
  }

  const res = await fetch(MORNING_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: GREEN_INVOICE_GRANT_TYPE,
      client_id: GREEN_INVOICE_CLIENT_ID,
      client_secret: GREEN_INVOICE_CLIENT_SECRET,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Morning auth failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number; token_type?: string };
  if (!data.access_token) throw new Error("Morning auth returned no access_token");
  return { accessToken: data.access_token, expiresIn: data.expires_in, tokenType: data.token_type };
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

/** Reduces a price by the customer's commission rate (a percentage, e.g. 20 for 20%), if set. */
function applyCommission(price: number, commissionRate?: number | null): number {
  if (!commissionRate || commissionRate <= 0) return price;
  return Math.round(price * (1 - commissionRate / 100) * 100) / 100;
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
  commissionRate?: number | null;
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

export type DocumentUrl = { origin: string | null; he: string | null };
export type CreatedDocument = { documentId: string; url: DocumentUrl };

async function postDocument(env: GreenInvoiceCreds, payload: Record<string, unknown>): Promise<CreatedDocument> {
  const { accessToken: token } = await getAccessToken(env);

  const res = await fetch(GREEN_INVOICE_DOCUMENTS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Green Invoice document create failed (${res.status}): ${body.slice(0, 500)}`);
  }

  const data = (await res.json()) as { id?: string; url?: { origin?: string; he?: string } };
  if (!data.id) throw new Error("Green Invoice document create returned no id");
  return { documentId: data.id, url: { origin: data.url?.origin ?? null, he: data.url?.he ?? null } };
}

function buildOrderPayload(order: OrderForInvoicing, type: number, description: string, emailOverride?: string) {
  const date = todayIso();
  return {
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
      emails: [emailOverride || order.customer.email],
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
      price: String(applyCommission(e.priceExclVat, order.customer.commissionRate)),
      currency: "ILS",
      // IncomeVatType.DEFAULT (0): price is excl. VAT, VAT is added on top per the
      // business's rate. IncomeVatType.INCLUDED (1) would treat `price` as the
      // VAT-inclusive total and back out the pre-tax amount instead — not what we want.
      vatType: 0,
    })),
  };
}

export async function createInvoiceForOrder(env: GreenInvoiceCreds, order: OrderForInvoicing): Promise<CreatedDocument> {
  if (!order.customer.documentType) {
    throw new Error("Customer has no document type set — cannot determine which Green Invoice document to create");
  }
  const type = GREEN_INVOICE_DOCUMENT_TYPE_CODES[order.customer.documentType];
  const description = DOCUMENT_DESCRIPTIONS[type];
  if (!description) {
    throw new Error(`Green Invoice document type ${type} (${order.customer.documentType}) is not specified yet`);
  }

  return postDocument(env, buildOrderPayload(order, type, description));
}

/**
 * Test-only: creates a type-10 document (price quote) against a test client
 * email. Not tied to any real customer/order — used only to verify the
 * /documents endpoint and payload shape before wiring createInvoiceForOrder
 * live for real customers.
 */
export async function createTestDocument(env: GreenInvoiceCreds, testEmail: string): Promise<CreatedDocument> {
  const payload = {
    description: "Test document",
    type: 10,
    date: todayIso(),
    dueDate: addDaysIso(todayIso(), 14),
    lang: "he",
    currency: "ILS",
    vatType: 0,
    rounding: true,
    signed: true,
    attachment: true,
    client: {
      name: "Test Client",
      emails: [testEmail],
      self: false,
    },
    income: [
      {
        description: "Test line item",
        quantity: "1",
        price: "1",
        currency: "ILS",
        vatType: 0, // DEFAULT: price is excl. VAT, VAT added on top
      },
    ],
  };

  return postDocument(env, payload);
}

/**
 * Test-only: creates a type-10 document (price quote) using a REAL order's
 * customer + events data, but forces type 10 (regardless of the customer's
 * actual documentType) and overrides the client email to a test address —
 * so nothing is ever sent to a real customer during testing.
 */
export async function createTestDocumentFromOrder(
  env: GreenInvoiceCreds,
  order: OrderForInvoicing,
  testEmail: string
): Promise<CreatedDocument> {
  const description = DOCUMENT_DESCRIPTIONS[10]!;
  return postDocument(env, buildOrderPayload(order, 10, description, testEmail));
}
