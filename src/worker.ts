import app from "./api";

type Env = { DB: D1Database; INVOICES_BUCKET: R2Bucket; ASSETS: Fetcher };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return app.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
