/**
 * Phase 2 — Green Invoice / Morning integration (not yet active).
 *
 * Requires an API key/secret from the Green Invoice (Morning) account.
 * Once available, set as Worker secrets: GREEN_INVOICE_API_KEY, GREEN_INVOICE_API_SECRET
 *
 * Wire-up plan: when an order's status is set to "Send Invoice", call
 * `createInvoiceForOrder` with the order + customer + events, store the
 * returned document id/url on the order, and flip status to "Invoice Sent".
 */

export type OrderForInvoicing = {
  orderId: number;
  customer: { displayName: string; invoiceName?: string | null; taxId: string; email: string };
  events: { name: string; priceExclVat: number; priceInclVat: number }[];
};

export async function createInvoiceForOrder(_order: OrderForInvoicing): Promise<{ documentId: string; url: string } | null> {
  // Not implemented yet — needs a Green Invoice / Morning API key.
  return null;
}
