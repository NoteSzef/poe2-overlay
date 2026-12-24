// Copies poe.ninja exchange overviews into static files the overlay can read.
// Usage: node mirror.mjs <output folder>. LEAGUES is an optional comma separated list.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = "https://poe.ninja/poe2/api/economy";
const USER_AGENT = "poe2-price-mirror/0.1 (personal use)";
// Keep in step with TYPES in crates/pricing/src/store.rs.
export const TYPES = [
  "Currency", "Fragments", "Abyss", "UncutGems", "LineageSupportGems", "Essences", "SoulCores", "Idols",
  "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Forgemarks",
];

/** Same rule as the app's cache folders. */
export const folderName = (league) => league.replace(/[^\p{Alphabetic}\p{N}]/gu, "-");

const readJson = async (path) => {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return undefined;
  }
};

const writeAtomic = async (path, text) => {
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
};

const usable = (body) => {
  try {
    const data = JSON.parse(body);
    return Object.keys(data.core.rates).length > 0 && Array.isArray(data.lines);
  } catch {
    return false;
  }
};

/**
 * Updates `out` in place. A category that cannot be fetched keeps its old file and old time,
 * so readers can tell how old it is.
 */
export async function mirror({ out, leagues, get = fetch, now = () => Math.floor(Date.now() / 1000), pause = 500 }) {
  const request = (url, headers = {}) =>
    get(url, { headers: { "User-Agent": USER_AGENT, ...headers }, signal: AbortSignal.timeout(20_000) });

  if (!leagues?.length) {
    const response = await request(`${BASE}/leagues`);
    if (!response.ok) throw new Error(`leagues: HTTP ${response.status}`);
    // The first softcore entry is the current league.
    const current = (await response.json()).map((l) => l.id).find((id) => !id.startsWith("HC ") && id !== "Hardcore");
    if (!current) throw new Error("leagues: no softcore league listed");
    leagues = [current];
  }

  let updated = 0;
  const failed = [];
  for (const league of leagues) {
    const folder = join(out, folderName(league));
    await mkdir(folder, { recursive: true });
    const meta = (await readJson(join(folder, "meta.json"))) ?? {};
    for (const type of TYPES) {
      const file = join(folder, `${type}.json`);
      const etag = (await readJson(file)) && meta[type]?.etag;
      let status;
      try {
        const url = `${BASE}/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`;
        const response = await request(url, etag ? { "If-None-Match": etag } : {});
        status = response.status;
        if (status === 304) {
          meta[type] = { at: now(), etag };
          updated++;
        } else {
          const body = response.ok ? await response.text() : "";
          if (!usable(body)) throw new Error(response.ok ? "unexpected response" : `HTTP ${status}`);
          await writeAtomic(file, body);
          meta[type] = { at: now(), etag: response.headers.get("etag") ?? undefined };
          updated++;
        }
      } catch (error) {
        failed.push(`${league}/${type}: ${error.message}`);
      }
      // Asked to slow down: stop and let the next run continue.
      if (status === 429) break;
      await new Promise((done) => setTimeout(done, pause));
    }
    await writeAtomic(join(folder, "meta.json"), JSON.stringify(meta));
  }
  return { updated, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2];
  if (!out) throw new Error("usage: node mirror.mjs <output folder>");
  const leagues = (process.env.LEAGUES ?? "").split(",").map((l) => l.trim()).filter(Boolean);
  const { updated, failed } = await mirror({ out, leagues });
  console.log(`updated ${updated}, failed ${failed.length}`);
  failed.forEach((line) => console.log(line));
  // Fail the run, so that GitHub reports it, only when nothing at all came through.
  if (updated === 0) process.exitCode = 1;
}
