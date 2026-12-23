import type {
  OrderStatus,
  EventStatus,
  BillingInvoiceStatus,
  CustomerType,
  DocumentType,
  OrderSource,
  EventType,
  Language,
  UserRole,
} from "../../shared/constants";

export type User = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  createdAt?: string;
};

export type Customer = {
  id: number;
  displayName: string;
  invoiceName?: string | null;
  taxId?: string | null;
  type: CustomerType;
  documentType?: DocumentType | null;
  streetAddress?: string | null;
  city?: string | null;
  zip?: string | null;
  phone?: string | null;
  email: string;
  commissionRate?: number | null;
  createdAt: string;
};

export type Contact = {
  id: number;
  customerId: number;
  name: string;
  phone?: string | null;
  email?: string | null;
};

export type CustomerDetail = Customer & { contacts: Contact[] };

export type EventContentItem = {
  id: number;
  name: string;
  language: Language;
};

export type EventRow = {
  id: number;
  orderId: number;
  name: string;
  status: EventStatus;
  notes?: string | null;
  date: string;
  time: string;
  transportMinutes: number;
  eventType: EventType;
  contentId: number;
  contentName?: string | null;
  contentLanguage?: Language | null;
  durationMinutes: number;
  venue?: string | null;
  priceExclVat: number;
  priceInclVat: number;
  billingInvoiceId?: number | null;
  calendarSyncError?: string | null;
};

export type EventListItem = EventRow & {
  orderName: string;
  customerId: number;
  customerName: string;
  customerCommissionRate?: number | null;
};

export type Invoice = {
  id: number;
  orderId: number;
  fileName: string;
  contentType?: string | null;
  sizeBytes?: number | null;
  uploadedAt: string;
};

export type OrderListItem = {
  id: number;
  customerId: number;
  customerName: string;
  name: string;
  status: OrderStatus;
  notes?: string | null;
  source: OrderSource;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  createdAt: string;
  numberOfEvents: number;
  totalExclVat: number;
  totalInclVat: number;
  nextEventDate?: string | null;
  nearestEventDate?: string | null;
  eventStatusCounts: Partial<Record<EventStatus, number>>;
  billingComplete: boolean;
};

export type BillingInvoice = {
  id: number;
  orderId: number;
  greenInvoiceDocumentId: string;
  greenInvoiceDocumentUrl?: string | null;
  status: BillingInvoiceStatus;
  createdAt: string;
  paidAt?: string | null;
  events: { id: number; name: string; date: string }[];
};

export type OrderDetail = Omit<OrderListItem, "customerName"> & {
  customer: Customer;
  events: EventRow[];
  invoices: Invoice[];
  billingInvoices: BillingInvoice[];
};
