// ponytail: one JSON file and one in-process lock, so exactly one app instance. Move to Postgres to run several.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = () => process.env.R2S_DATA_DIR || join(process.cwd(), ".data");

export function load() {
  try {
    return JSON.parse(readFileSync(join(dir(), "state.json"), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e; // a damaged state file must stop the app, never reset it
    return { users: {}, inboxes: {}, seenMail: [] };
  }
}

export function save(state) {
  mkdirSync(dir(), { recursive: true, mode: 0o700 });
  const tmp = join(dir(), "state.tmp");
  writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
  renameSync(tmp, join(dir(), "state.json"));
}

// everything that reads then writes state, or spends money, goes through here one at a time
export function locked(fn) {
  const next = (globalThis.__r2sLock ?? Promise.resolve()).then(fn);
  globalThis.__r2sLock = next.catch(() => {});
  return next;
}
