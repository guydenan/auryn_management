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
};

export type Variables = {
  user: AppUser | null;
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };
