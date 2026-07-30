import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizeLeaderboardSubmission,
  sortLeaderboard,
  shortLeaderboardAddress,
} from "../js/leaderboard.js";
import { createMoltWingServer } from "../server.js";
import { createLeaderboardApi } from "../api/leaderboard.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const ADDRESS_A = "BgTRijKVHNq1dCmn95QNp4HpoBJvQxSSW1foJtNrY6T6";
const ADDRESS_B = "EbAn9aov68tAGuTBFx56LC2DffefHHQ7oKbDDvViFYqX";

test("leaderboard submissions require an X1-style address and bounded integer score", () => {
  assert.deepEqual(normalizeLeaderboardSubmission({ address: ADDRESS_A, score: 123456, level: 7 }), {
    address: ADDRESS_A,
    score: 123456,
    level: 7,
  });
  for (const bad of [
    { address: "bad", score: 1, level: 1 },
    { address: ADDRESS_A, score: -1, level: 1 },
    { address: ADDRESS_A, score: 1.5, level: 1 },
    { address: ADDRESS_A, score: 1, level: 0 },
  ]) assert.equal(normalizeLeaderboardSubmission(bad), null);
  assert.equal(shortLeaderboardAddress(ADDRESS_A), "BgTRij…Y6T6");
});

test("leaderboard sorting is score-first, deterministic, and capped", () => {
  const rows = sortLeaderboard([
    { address: ADDRESS_A, score: 50, level: 2, updatedAt: "2026-01-02T00:00:00.000Z" },
    { address: ADDRESS_B, score: 90, level: 1, updatedAt: "2026-01-01T00:00:00.000Z" },
  ], 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].address, ADDRESS_B);
  assert.equal(rows[0].rank, 1);
});

test("global leaderboard API keeps only each address high score and persists it", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "moltwing-leaderboard-"));
  const leaderboardFile = join(dir, "leaderboard.json");
  const server = createMoltWingServer({ rootDir: root, leaderboardFile });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  t.after(() => new Promise((resolveClose) => server.close(resolveClose)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body) => fetch(`${base}/api/leaderboard`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal((await fetch(`${base}/api/leaderboard`)).status, 200);
  assert.equal((await post({ address: "bad", score: 10, level: 1 })).status, 400);
  assert.equal((await post({ address: ADDRESS_A, score: 1000, level: 2 })).status, 200);
  assert.equal((await post({ address: ADDRESS_A, score: 900, level: 3 })).status, 200);
  assert.equal((await post({ address: ADDRESS_B, score: 2000, level: 1 })).status, 200);
  const response = await fetch(`${base}/api/leaderboard?limit=10`);
  const payload = await response.json();
  assert.deepEqual(payload.entries.map(({ address, score, rank }) => ({ address, score, rank })), [
    { address: ADDRESS_B, score: 2000, rank: 1 },
    { address: ADDRESS_A, score: 1000, rank: 2 },
  ]);
  const persisted = JSON.parse(await readFile(leaderboardFile, "utf8"));
  assert.equal(persisted.length, 2);
});

test("leaderboard UI is end-screen scoped and loaded as a local module", async () => {
  const [html, css] = await Promise.all([
    readFile(join(root, "index.html"), "utf8"),
    readFile(join(root, "css/wallet.css"), "utf8"),
  ]);
  assert.match(html, /id="end"[\s\S]*id="global-leaderboard"[\s\S]*id="leaderboard-list"/);
  assert.match(html, /js\/leaderboard\.js/);
  assert.match(css, /#global-leaderboard/);
});

test("Vercel leaderboard API keeps the highest score per wallet address", async () => {
  const rows = new Map();
  const store = {
    async list(limit) {
      return sortLeaderboard([...rows.values()], limit);
    },
    async upsert(submission) {
      const previous = rows.get(submission.address),
        updated = !previous || submission.score > previous.score;
      if (updated)
        rows.set(submission.address, { ...submission, updatedAt: "2026-07-29T00:00:00.000Z" });
      return { updated, personalBest: updated ? submission.score : previous.score };
    },
    async rateAllowed() { return true; },
  };
  const api = createLeaderboardApi({ store });
  function response() {
    return {
      statusCode: 0,
      payload: null,
      status(code) { this.statusCode = code; return this; },
      json(value) { this.payload = value; },
    };
  }
  for (const [address, score, level] of [
    [ADDRESS_A, 1000, 2],
    [ADDRESS_A, 900, 3],
    [ADDRESS_B, 2000, 1],
  ]) {
    const res = response();
    await api({ method: "POST", body: { address, score, level }, headers: {} }, res);
    assert.equal(res.statusCode, 200);
  }
  const res = response();
  await api({ method: "GET", query: { limit: "10" }, headers: {} }, res);
  assert.deepEqual(res.payload.entries.map(({ address, score }) => ({ address, score })), [
    { address: ADDRESS_B, score: 2000 },
    { address: ADDRESS_A, score: 1000 },
  ]);
});
