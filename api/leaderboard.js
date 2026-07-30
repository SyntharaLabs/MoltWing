import { createHash } from "node:crypto";
import {
  normalizeLeaderboardSubmission,
  sortLeaderboard,
} from "../js/leaderboard.js";

const SCORE_KEY = "moltwing:leaderboard:v1:scores";
const ENTRY_KEY = "moltwing:leaderboard:v1:entries";
const MAX_ENTRIES = 5000;
const UPSERT_SCRIPT = `
local previous = redis.call("ZSCORE", KEYS[1], ARGV[1])
local updated = 0
if (not previous) or (tonumber(ARGV[2]) > tonumber(previous)) then
  redis.call("ZADD", KEYS[1], ARGV[2], ARGV[1])
  redis.call("HSET", KEYS[2], ARGV[1], ARGV[3])
  updated = 1
end
local excess = redis.call("ZCARD", KEYS[1]) - tonumber(ARGV[4])
if excess > 0 then
  local removed = redis.call("ZRANGE", KEYS[1], 0, excess - 1)
  if #removed > 0 then
    redis.call("ZREM", KEYS[1], unpack(removed))
    redis.call("HDEL", KEYS[2], unpack(removed))
  end
end
return updated
`;
const RATE_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return count
`;

function configuration(env) {
  const url = env.MOLTWING_LEADERBOARD_REST_URL || env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.MOLTWING_LEADERBOARD_REST_TOKEN || env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Object.assign(new Error("leaderboard storage is not configured"), { status: 503 });
  return { url: url.replace(/\/$/, ""), token };
}

export function createUpstashLeaderboardStore({
  fetchImpl = fetch,
  env = process.env,
  now = () => new Date(),
} = {}) {
  const { url, token } = configuration(env);
  async function command(parts) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(parts),
    });
    if (!response.ok) throw new Error(`leaderboard storage HTTP ${response.status}`);
    const payload = await response.json();
    if (payload?.error) throw new Error("leaderboard storage command failed");
    return payload?.result;
  }
  return Object.freeze({
    async list(limit = 10) {
      const values = (await command(["HVALS", ENTRY_KEY])) || [];
      const entries = values.flatMap((value) => {
        try {
          const parsed = JSON.parse(value), normalized = normalizeLeaderboardSubmission(parsed);
          return normalized ? [{ ...normalized, updatedAt: String(parsed.updatedAt || "") }] : [];
        } catch {
          return [];
        }
      });
      return sortLeaderboard(entries, limit);
    },
    async upsert(submission) {
      const entry = { ...submission, updatedAt: now().toISOString() };
      const updated = Number(await command([
        "EVAL", UPSERT_SCRIPT, "2", SCORE_KEY, ENTRY_KEY,
        submission.address, String(submission.score), JSON.stringify(entry), String(MAX_ENTRIES),
      ])) === 1;
      const personalBest = Number(await command(["ZSCORE", SCORE_KEY, submission.address]));
      return { updated, personalBest };
    },
    async rateAllowed(identifier, limit = 30, seconds = 60) {
      const digest = createHash("sha256").update(String(identifier || "unknown")).digest("hex").slice(0, 24);
      const count = Number(await command([
        "EVAL", RATE_SCRIPT, "1", `moltwing:leaderboard:v1:rate:${digest}`, String(seconds),
      ]));
      return count <= limit;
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
  return String(Array.isArray(forwarded) ? forwarded[0] : forwarded || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
}

export function createLeaderboardApi({ store = null, env = process.env } = {}) {
  let resolvedStore = store;
  const getStore = () => (resolvedStore ||= createUpstashLeaderboardStore({ env }));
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
      return send(res, 200, {
        ...result,
        entries: await activeStore.list(10),
      });
    } catch (error) {
      return send(res, Number(error?.status) || 503, { error: "leaderboard unavailable" });
    }
  };
}

export default createLeaderboardApi();
