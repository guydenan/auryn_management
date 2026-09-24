import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import {
  ORDER_STATUSES,
  EVENT_STATUSES,
  BILLING_INVOICE_STATUSES,
  CUSTOMER_TYPES,
  DOCUMENT_TYPES,
  ORDER_SOURCES,
  EVENT_TYPES,
  LANGUAGES,
  USER_ROLES,
} from "../shared/constants";

export {
  ORDER_STATUSES,
  EVENT_STATUSES,
  BILLING_INVOICE_STATUSES,
  CUSTOMER_TYPES,
  DOCUMENT_TYPES,
  ORDER_SOURCES,
  EVENT_TYPES,
  LANGUAGES,
  USER_ROLES,
};

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: USER_ROLES }).notNull().default("staff"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  displayName: text("display_name").notNull(),
  invoiceName: text("invoice_name"),
  taxId: text("tax_id"),
  type: text("type", { enum: CUSTOMER_TYPES }).notNull(),
  documentType: text("document_type", { enum: DOCUMENT_TYPES }),
  streetAddress: text("street_address"),
  city: text("city"),
  zip: text("zip"),
  phone: text("phone"),
  email: text("email").notNull(),
  commissionRate: real("commission_rate"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const contacts = sqliteTable("contacts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const eventContent = sqliteTable("event_content", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  language: text("language", { enum: LANGUAGES }).notNull(),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id")
    .notNull()
    .references(() => customers.id),
  name: text("name").notNull(),
  status: text("status", { enum: ORDER_STATUSES }).notNull().default("Lead"),
  notes: text("notes"),
  source: text("source", { enum: ORDER_SOURCES }).notNull(),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const billingInvoices = sqliteTable("billing_invoices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  greenInvoiceDocumentId: text("green_invoice_document_id").notNull(),
  greenInvoiceDocumentUrl: text("green_invoice_document_url"),
  r2Key: text("r2_key"),
  status: text("status", { enum: BILLING_INVOICE_STATUSES }).notNull().default("Sent"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  paidAt: text("paid_at"),
});

export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  status: text("status", { enum: EVENT_STATUSES }).notNull().default("Lead"),
  notes: text("notes"),
  date: text("date").notNull(),
  time: text("time").notNull(),
  transportMinutes: integer("transport_minutes").notNull(),
  eventType: text("event_type", { enum: EVENT_TYPES }).notNull(),
  contentId: integer("content_id")
    .notNull()
    .references(() => eventContent.id),
  durationMinutes: integer("duration_minutes").notNull(),
  venue: text("venue"),
  priceExclVat: real("price_excl_vat").notNull(),
  priceInclVat: real("price_incl_vat").notNull(),
  billingInvoiceId: integer("billing_invoice_id").references(() => billingInvoices.id),
  calendarEventId: text("calendar_event_id"),
  calendarTravelEventId: text("calendar_travel_event_id"),
  // Last Google Calendar sync failure for this event; null once a sync succeeds.
  calendarSyncError: text("calendar_sync_error"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const invoices = sqliteTable("invoices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  r2Key: text("r2_key").notNull(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type"),
  sizeBytes: integer("size_bytes"),
  uploadedBy: integer("uploaded_by").references(() => users.id),
  uploadedAt: text("uploaded_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});
