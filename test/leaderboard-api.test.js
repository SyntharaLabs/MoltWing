import assert from "node:assert/strict";
import test from "node:test";
import {
  createLeaderboardApi,
  createPostgresLeaderboardStore,
} from "../api/leaderboard.js";

const A = "BgTRijKVHNq1dCmn95QNp4HpoBJvQxSSW1foJtNrY6T6";
const B = "oKaj53cTHEXWwraNim86KQMxaHmTCHxUoCkG7kC7vrJ";

function fakeDatabase() {
  const rows = new Map();
  const calls = [];
  return {
    rows,
    calls,
    async query(text, values = []) {
      calls.push({ text, values });
      if (text.includes("CREATE TABLE")) return { rows: [] };
      if (text.startsWith("WITH upserted")) {
        const [address, score, level, updatedAt] = values;
        const previous = rows.get(address);
        const updated = !previous || score > previous.score;
        if (updated) rows.set(address, { address, score, level, updated_at: updatedAt });
        return { rows: [{ updated, personal_best: rows.get(address).score }] };
      }
      if (text.startsWith("DELETE FROM")) return { rows: [] };
      if (text.startsWith("SELECT address")) {
        const limit = values[0];
        return {
          rows: [...rows.values()]
            .sort((a, b) => b.score - a.score || b.level - a.level || a.address.localeCompare(b.address))
            .slice(0, limit),
        };
      }
      throw new Error(`unexpected SQL: ${text}`);
    },
  };
}

function response() {
  return {
    statusCode: 0,
    payload: null,
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };
}

test("PostgreSQL leaderboard keeps one highest score per wallet", async () => {
  const db = fakeDatabase();
  let tick = 0;
  const store = createPostgresLeaderboardStore({
    query: db.query,
    now: () => new Date(`2026-07-29T00:00:0${tick++}.000Z`),
  });
  assert.deepEqual(await store.upsert({ address: A, score: 900, level: 2 }), {
    updated: true,
    personalBest: 900,
  });
  assert.deepEqual(await store.upsert({ address: A, score: 800, level: 9 }), {
    updated: false,
    personalBest: 900,
  });
  assert.deepEqual(await store.upsert({ address: B, score: 1200, level: 3 }), {
    updated: true,
    personalBest: 1200,
  });
  const entries = await store.list(10);
  assert.deepEqual(entries.map(({ address, score, rank }) => ({ address, score, rank })), [
    { address: B, score: 1200, rank: 1 },
    { address: A, score: 900, rank: 2 },
  ]);
  assert.equal(db.rows.size, 2);
  const writes = db.calls.filter((call) => call.text.startsWith("WITH upserted"));
  assert.equal(writes.length, 3);
  assert.ok(writes.every((call) => call.text.includes("VALUES ($1, $2, $3, $4)")));
});

test("API rejects invalid entries before any leaderboard write", async () => {
  let writes = 0;
  const store = {
    async list() { return []; },
    async rateAllowed() { return true; },
    async upsert() { writes += 1; return { updated: true, personalBest: 1 }; },
  };
  const api = createLeaderboardApi({ store });
  const res = response();
  await api({ method: "POST", body: { address: "not-an-x1-address", score: 1, level: 1 }, headers: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.payload, { error: "invalid leaderboard entry" });
  assert.equal(writes, 0);
});
