export const ORDER_STATUSES = ["Lead", "Invited", "Canceled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const EVENT_STATUSES = ["Lead", "Invited", "Complete", "Invoice Sent", "Payment Received", "Canceled"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const MANUALLY_SETTABLE_EVENT_STATUSES = ["Invited", "Complete", "Canceled"] as const;

export const BILLING_INVOICE_STATUSES = ["Sent", "Paid"] as const;
export type BillingInvoiceStatus = (typeof BILLING_INVOICE_STATUSES)[number];

/**
 * Dropdown options for an event's status, given its current status and whether
 * it's billed. Includes the current value itself so a <select> renders correctly.
 * Empty means read-only (system-managed) — render a plain badge instead.
 */
export function manualEventStatusOptions(current: EventStatus, billed: boolean): EventStatus[] {
  if (billed) return [];
  if (current === "Invited") return ["Invited", "Complete", "Canceled"];
  if (current === "Complete") return ["Complete", "Canceled"];
  return [];
}

/**
 * Dropdown options for an order's status, given its current status and whether
 * canceling is currently allowed (blocked once any event is Complete or later).
 * Terminal (Canceled) returns [] — render a plain badge instead.
 */
export function orderStatusOptions(current: OrderStatus, canCancel: boolean): OrderStatus[] {
  if (current === "Canceled") return [];
  const options: OrderStatus[] = ["Lead", "Invited"];
  if (canCancel) options.push("Canceled");
  return options;
}

export const CUSTOMER_TYPES = ["Agency", "Company", "Private"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const DOCUMENT_TYPES = ["חשבונית מס", "חשבונית מס-קבלה", "הצעת מחיר"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const ORDER_SOURCES = ["Agency", "Direct", "Free"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const EVENT_TYPES = ["Talk", "Panel", "Anchor", "Other"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const LANGUAGES = ["Hebrew", "English"] as const;
export type Language = (typeof LANGUAGES)[number];

export const USER_ROLES = ["admin", "staff"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const VAT_RATE = 0.18;

export function toInclVat(exclVat: number): number {
  return Math.round(exclVat * (1 + VAT_RATE) * 100) / 100;
}

/**
 * Reduces a price by the customer's commission rate (a percentage, e.g. 20 for 20%), if set.
 * Used both for invoice line prices and for net revenue in Reports, so the two always agree.
 */
export function applyCommission(price: number, commissionRate?: number | null): number {
  if (!commissionRate || commissionRate <= 0) return price;
  return Math.round(price * (1 - commissionRate / 100) * 100) / 100;
}
