import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const DOMAIN = Buffer.from("moltwing-frontend-tree-v1\0", "utf8");
const EXPECTED = Object.freeze({
  files: 225,
  bytes: 94_512_213,
  treeSha256V1: "b759626cd2d675014bf53fc16bc7ddfa3c0002421fb8d99fc6f6ddbe686269d2",
});

function u32(value) {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value);
  return out;
}

function u64(value) {
  const out = Buffer.alloc(8);
  out.writeBigUInt64BE(BigInt(value));
  return out;
}

async function regularFiles(root, directory = root, out = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => Buffer.from(a.name).compare(Buffer.from(b.name)));
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) assert.fail(`static output contains symlink: ${relative(root, path)}`);
    if (entry.isDirectory()) await regularFiles(root, path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

test("isolated mobile candidate has the exact approved framed identity", async () => {
  const root = resolve(".vercel-static");
  const files = await regularFiles(root);
  const records = [];
  let bytes = 0;
  for (const path of files) {
    const name = relative(root, path).split("\\").join("/");
    const data = await readFile(path);
    records.push({ name, data });
    bytes += data.length;
  }
  records.sort((a, b) => Buffer.from(a.name).compare(Buffer.from(b.name)));
  const hash = createHash("sha256").update(DOMAIN).update(u32(records.length)).update(u64(bytes));
  for (const { name, data } of records) {
    const path = Buffer.from(name, "utf8");
    hash.update(u32(path.length)).update(path).update(u64(data.length)).update(data);
  }
  const names = new Set(records.map(({ name }) => name));
  for (const required of ["index.html", "js/main.js", "js/mobile-launch-readiness.js", "js/touch-controls.js", "js/logic.js", "js/waves.js", "js/leaderboard.js", "css/mouse-reticle.css"])
    assert.equal(names.has(required), true, required);
  for (const excluded of ["api/leaderboard.js", "server.js", "package.json", "data/leaderboard.json", "test/leaderboard.test.js"])
    assert.equal(names.has(excluded), false, excluded);
  assert.deepEqual({ files: records.length, bytes, treeSha256V1: hash.digest("hex") }, EXPECTED);
});
