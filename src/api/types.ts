export type AppUser = {
  id: number;
  name: string;
  email: string;
  role: "admin" | "staff";
};

export type Bindings = {
  DB: D1Database;
  INVOICES_BUCKET: R2Bucket;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
  GREEN_INVOICE_GRANT_TYPE?: string;
  GREEN_INVOICE_CLIENT_ID?: string;
  GREEN_INVOICE_CLIENT_SECRET?: string;
};

export type Variables = {
  user: AppUser | null;
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };
