import { createHash } from "node:crypto";
import pg from "pg";
import {
  normalizeLeaderboardSubmission,
  sortLeaderboard,
} from "../js/leaderboard.js";

const { Pool } = pg;
const MAX_ENTRIES = 5000;
const TABLE = "public.moltwing_leaderboard_scores";
const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
  address varchar(44) PRIMARY KEY,
  score bigint NOT NULL CHECK (score >= 0 AND score <= 1000000000000),
  level integer NOT NULL CHECK (level >= 1 AND level <= 10000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moltwing_leaderboard_rank_idx
  ON ${TABLE} (score DESC, level DESC, updated_at ASC, address ASC);
`;

let sharedPool = null;
const rateBuckets = new Map();

function databaseUrl(env) {
  const value = String(env.DATABASE_URL || "").trim();
  if (!value) throw Object.assign(new Error("leaderboard storage is not configured"), { status: 503 });
  return value;
}

function defaultQuery(env) {
  sharedPool ||= new Pool({
    connectionString: databaseUrl(env),
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
  });
  return (text, values) => sharedPool.query(text, values);
}

export function createPostgresLeaderboardStore({
  env = process.env,
  query = null,
  now = () => new Date(),
} = {}) {
  const execute = query || defaultQuery(env);
  let ready = null;
  const ensureReady = () => (ready ||= execute(CREATE_SQL));
  return Object.freeze({
    async list(limit = 10) {
      await ensureReady();
      const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 10)));
      const result = await execute(
        `SELECT address, score, level, updated_at
           FROM ${TABLE}
          ORDER BY score DESC, level DESC, updated_at ASC, address ASC
          LIMIT $1`,
        [safeLimit],
      );
      return sortLeaderboard(
        result.rows.map((row) => ({
          address: String(row.address),
          score: Number(row.score),
          level: Number(row.level),
          updatedAt: new Date(row.updated_at).toISOString(),
        })),
        safeLimit,
      );
    },
    async upsert(submission) {
      await ensureReady();
      const updatedAt = now().toISOString();
      const result = await execute(
        `WITH upserted AS (
           INSERT INTO ${TABLE} (address, score, level, updated_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (address) DO UPDATE SET
             score = EXCLUDED.score,
             level = EXCLUDED.level,
             updated_at = EXCLUDED.updated_at
           WHERE EXCLUDED.score > ${TABLE}.score
           RETURNING score
         )
         SELECT EXISTS(SELECT 1 FROM upserted) AS updated,
                COALESCE(
                  (SELECT score FROM upserted),
                  (SELECT score FROM ${TABLE} WHERE address = $1)
                ) AS personal_best`,
        [submission.address, submission.score, submission.level, updatedAt],
      );
      const row = result.rows[0] || {};
      if (row.updated) {
        await execute(
          `DELETE FROM ${TABLE}
            WHERE address IN (
              SELECT address FROM ${TABLE}
              ORDER BY score DESC, level DESC, updated_at ASC, address ASC
              OFFSET $1
            )`,
          [MAX_ENTRIES],
        );
      }
      return { updated: Boolean(row.updated), personalBest: Number(row.personal_best) };
    },
    async rateAllowed(identifier, limit = 30, seconds = 60) {
      const digest = createHash("sha256")
        .update(String(identifier || "unknown"))
        .digest("hex")
        .slice(0, 24);
      const current = Date.now(), windowMs = seconds * 1000;
      const bucket = rateBuckets.get(digest);
      if (!bucket || current >= bucket.expiresAt) {
        rateBuckets.set(digest, { count: 1, expiresAt: current + windowMs });
        if (rateBuckets.size > 1000)
          for (const [key, value] of rateBuckets)
            if (current >= value.expiresAt) rateBuckets.delete(key);
        return true;
      }
      bucket.count += 1;
      return bucket.count <= limit;
    },
  });
}

function requestBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return null;
}

function send(res, status, payload) {
  res.setHeader?.("cache-control", "no-store");
  res.setHeader?.("x-content-type-options", "nosniff");
  if (typeof res.status === "function") return res.status(status).json(payload);
  res.statusCode = status;
  res.setHeader?.("content-type", "application/json; charset=utf-8");
  return res.end(JSON.stringify(payload));
}

function requestedLimit(req) {
  const raw = req.query?.limit ?? new URL(req.url || "/api/leaderboard", "http://localhost").searchParams.get("limit");
  return Math.max(1, Math.min(100, Math.floor(Number(raw) || 10)));
}

function clientIdentity(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  return String(Array.isArray(forwarded) ? forwarded[0] : forwarded || req.socket?.remoteAddress || "unknown")
    .split(",")[0]
    .trim();
}

export function createLeaderboardApi({ store = null, env = process.env } = {}) {
  let resolvedStore = store;
  const getStore = () => (resolvedStore ||= createPostgresLeaderboardStore({ env }));
  return async function leaderboardApi(req, res) {
    try {
      const activeStore = getStore();
      if (req.method === "GET")
        return send(res, 200, { entries: await activeStore.list(requestedLimit(req)) });
      if (req.method !== "POST") {
        res.setHeader?.("allow", "GET, POST");
        return send(res, 405, { error: "method not allowed" });
      }
      if (!(await activeStore.rateAllowed(clientIdentity(req))))
        return send(res, 429, { error: "rate limit" });
      const submission = normalizeLeaderboardSubmission(requestBody(req));
      if (!submission) return send(res, 400, { error: "invalid leaderboard entry" });
      const result = await activeStore.upsert(submission);
      return send(res, 200, { ...result, entries: await activeStore.list(10) });
    } catch (error) {
      return send(res, Number(error?.status) || 503, { error: "leaderboard unavailable" });
    }
  };
}

export default createLeaderboardApi();
