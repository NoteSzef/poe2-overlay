// Synthetic server responses. Run: node --test price-mirror/mirror.test.mjs

import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { folderName, mirror, TYPES } from "./mirror.mjs";

const GOOD = JSON.stringify({ core: { primary: "divine", rates: { exalted: 300 } }, lines: [] });

function server(reply) {
  const calls = [];
  const get = async (url, { headers }) => {
    calls.push({ url, headers });
    if (url.endsWith("/leagues")) return Response.json([{ id: "New League" }, { id: "HC New League" }]);
    return reply(url, headers);
  };
  return { calls, get };
}

const out = () => mkdtemp(join(tmpdir(), "mirror-"));
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const ok = () => new Response(GOOD, { headers: { etag: "W/1" } });

test("publishes every category of the current softcore league", async () => {
  const [dir, net] = [await out(), server(ok)];
  const result = await mirror({ out: dir, get: net.get, now: () => 100, pause: 0 });
  assert.deepEqual(result, { updated: TYPES.length, failed: [] });
  const meta = await json(join(dir, "New-League", "meta.json"));
  assert.deepEqual(meta.Currency, { at: 100, etag: "W/1" });
  assert.equal(await readFile(join(dir, "New-League", "Runes.json"), "utf8"), GOOD);
});

test("sends etags and counts not modified as fresh", async () => {
  const dir = await out();
  await mirror({ out: dir, get: server(ok).get, now: () => 100, pause: 0 });
  const net = server(() => new Response(null, { status: 304 }));
  await mirror({ out: dir, get: net.get, now: () => 200, pause: 0 });
  assert.equal(net.calls[1].headers["If-None-Match"], "W/1");
  assert.equal((await json(join(dir, "New-League", "meta.json"))).Currency.at, 200);
});

test("keeps old data and its old time when the source breaks", async () => {
  const dir = await out();
  await mirror({ out: dir, get: server(ok).get, now: () => 100, pause: 0 });
  const result = await mirror({ out: dir, get: server(() => new Response("<html>")).get, now: () => 200, pause: 0 });
  assert.equal(result.updated, 0);
  assert.equal((await json(join(dir, "New-League", "meta.json"))).Currency.at, 100);
  assert.equal(await readFile(join(dir, "New-League", "Currency.json"), "utf8"), GOOD);
});

test("stops when told to slow down", async () => {
  const net = server(() => new Response("", { status: 429 }));
  await mirror({ out: await out(), leagues: ["New League"], get: net.get, pause: 0 });
  assert.equal(net.calls.length, 1);
});

test("folder names match the app", () => {
  assert.equal(folderName("../..\\x y"), "------x-y");
});
