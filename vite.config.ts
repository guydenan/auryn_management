import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import { LOCAL_STATE_PATH } from "./scripts/local-state.mjs";

export default defineConfig({
  plugins: [react(), cloudflare({ persistState: { path: LOCAL_STATE_PATH } })],
});
