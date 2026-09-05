export const STATUSES = [
  "Lead",
  "Invited",
  "Complete",
  "Send Invoice",
  "Invoice Sent",
  "Payment Received",
  "Canceled",
] as const;
export type Status = (typeof STATUSES)[number];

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
