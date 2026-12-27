// Starts the server with no console attached, so a stray Ctrl+C can't reach it and it outlives
// the window that started it. Output is appended to dev.log. Doesn't survive a reboot.
// Usage: node scripts/start-detached.mjs
import { spawn } from "node:child_process";
import { openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const log = openSync(resolve(root, "dev.log"), "a");
const child = spawn(process.execPath, ["--no-warnings", "--import", "tsx", "src/index.ts"], {
  cwd: root,
  detached: true,
  windowsHide: true,
  stdio: ["ignore", log, log],
});
child.unref();
console.log(`Server started, pid ${child.pid}`);
