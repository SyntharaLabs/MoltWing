import http from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  normalizeLeaderboardSubmission,
  sortLeaderboard,
} from "./js/leaderboard.js";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

function sendJson(res, status, value) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(value));
}

async function readJsonBody(req, maxBytes = 8192) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("body too large"), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("invalid JSON"), { status: 400 });
  }
}

export function createMoltWingServer({
  rootDir = process.cwd(),
  leaderboardFile = resolve(rootDir, "data", "leaderboard.json"),
  now = () => new Date(),
} = {}) {
  const root = resolve(rootDir),
    rate = new Map();
  let entriesPromise,
    writeQueue = Promise.resolve();
  async function entries() {
    if (!entriesPromise)
      entriesPromise = readFile(leaderboardFile, "utf8")
        .then((body) => {
          const parsed = JSON.parse(body);
          return Array.isArray(parsed) ? parsed : [];
        })
        .catch((error) => {
          if (error.code === "ENOENT") return [];
          throw error;
        });
    return entriesPromise;
  }
  async function persist(rows) {
    await mkdir(dirname(leaderboardFile), { recursive: true });
    const temporary = `${leaderboardFile}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(rows, null, 2)}\n`, "utf8");
    await rename(temporary, leaderboardFile);
  }
  async function upsert(submission) {
    let result;
    writeQueue = writeQueue.then(async () => {
      const rows = await entries(),
        existing = rows.find((row) => row.address === submission.address),
        updated = !existing || submission.score > existing.score;
      if (updated) {
        const timestamp = now().toISOString();
        if (existing) Object.assign(existing, submission, { updatedAt: timestamp });
        else rows.push({ ...submission, updatedAt: timestamp });
        const retained = sortLeaderboard(rows, 5000).map(({ rank, ...entry }) => entry);
        rows.splice(0, rows.length, ...retained);
        await persist(rows);
      }
      result = {
        updated,
        personalBest: updated ? submission.score : existing.score,
        entries: sortLeaderboard(rows, 10),
      };
    });
    await writeQueue;
    return result;
  }
  function rateAllowed(req) {
    const key = req.socket.remoteAddress || "unknown",
      timestamp = Date.now(),
      record = rate.get(key);
    if (!record || timestamp - record.startedAt >= 60_000) {
      rate.set(key, { startedAt: timestamp, count: 1 });
      return true;
    }
    record.count++;
    return record.count <= 30;
  }
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/leaderboard") {
        if (req.method === "GET") {
          const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 10));
          return sendJson(res, 200, { entries: sortLeaderboard(await entries(), limit) });
        }
        if (req.method === "POST") {
          if (!rateAllowed(req)) return sendJson(res, 429, { error: "rate limit" });
          if (!String(req.headers["content-type"] || "").startsWith("application/json"))
            return sendJson(res, 415, { error: "JSON required" });
          const submission = normalizeLeaderboardSubmission(await readJsonBody(req));
          if (!submission) return sendJson(res, 400, { error: "invalid leaderboard entry" });
          return sendJson(res, 200, await upsert(submission));
        }
        res.writeHead(405, { allow: "GET, POST" });
        return res.end("Method not allowed");
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { allow: "GET, HEAD" });
        return res.end("Method not allowed");
      }
      const relative = decodeURIComponent(url.pathname === "/" ? "index.html" : url.pathname.slice(1)),
        file = resolve(root, relative);
      if (file !== root && !file.startsWith(`${root}${sep}`)) throw Object.assign(new Error("bad path"), { status: 403 });
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": types[extname(file).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch (error) {
      if (String(req.url || "").startsWith("/api/"))
        return sendJson(res, error.status || 500, { error: error.status ? error.message : "server error" });
      res.writeHead(error.status || 404, { "content-type": "text/plain; charset=utf-8" });
      res.end(error.status === 403 ? "Forbidden" : "Not found");
    }
  });
}

const isDirect = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isDirect) {
  const port = Number(process.env.PORT || 4173),
    server = createMoltWingServer();
  server.listen(port, () => console.log(`MoltWing ready at http://localhost:${port}`));
}
