// Runs wrangler against the shared local state dir (see local-state.mjs),
// e.g. `node scripts/wrangler-local.mjs d1 migrations apply auryn-db --local`.
// Invokes wrangler's JS entry with node directly (no shell), so arguments
// containing spaces or quotes — like SQL for `d1 execute --command` — pass through intact.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { LOCAL_STATE_PATH } from "./local-state.mjs";

const wranglerBin = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const result = spawnSync(process.execPath, [wranglerBin, ...process.argv.slice(2), "--persist-to", LOCAL_STATE_PATH], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
