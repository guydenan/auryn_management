import os from "node:os";
import path from "node:path";

/**
 * Where local dev keeps its D1/R2 state. Kept outside the project folder on
 * purpose: on this machine the project lives under Desktop, where antivirus
 * folder protection (Norton Data Protector) silently blocks workerd from
 * writing, so local D1 fails with SQLITE_READONLY. Override with
 * AURYN_LOCAL_STATE if needed.
 */
export const LOCAL_STATE_PATH =
  process.env.AURYN_LOCAL_STATE || path.join(os.homedir(), ".auryn-management", "wrangler-state");
