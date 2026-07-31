import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const GOLDEN_CHANGED = new Set([
  "css/controls.css",
  "index.html",
  "js/assets.js",
  "js/audio.js",
  "js/continue.js",
  "js/main.js",
  "js/portrait-camera.js",
  "js/render.js",
  "js/reward.js",
  "js/reward-bootstrap.js",
]);
const MOBILE_ADDED = ["js/mobile-launch-readiness.js", "js/touch-controls.js"];

async function regularFiles(root, directory = root, out = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await regularFiles(root, path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

test("isolated mobile output preserves every non-allowlisted golden desktop byte", async () => {
  const root = resolve(".vercel-static");
  const golden = JSON.parse(await readFile(resolve("docs/live-desktop-golden.json"), "utf8"));
  assert.equal(golden.deployment, "dpl_8o1a3B3G78Mt2oLZqArbHAZZp83u");

  const candidate = new Map();
  for (const path of await regularFiles(root)) {
    const name = relative(root, path).split("\\").join("/");
    const data = await readFile(path);
    candidate.set(name, { bytes: data.length, sha256: sha256(data) });
  }

  for (const record of golden.files) {
    assert.equal(candidate.has(record.path), true, `missing golden file: ${record.path}`);
    const actual = candidate.get(record.path);
    if (GOLDEN_CHANGED.has(record.path)) {
      assert.notEqual(actual.sha256, record.sha256, `allowlisted mobile file did not change: ${record.path}`);
    } else {
      assert.deepEqual(actual, { bytes: record.bytes, sha256: record.sha256 }, record.path);
    }
  }

  const goldenNames = new Set(golden.files.map(({ path }) => path));
  const added = [...candidate.keys()].filter((path) => !goldenNames.has(path)).sort();
  assert.deepEqual(added, MOBILE_ADDED);
  assert.deepEqual([...GOLDEN_CHANGED].sort(), [
    "css/controls.css",
    "index.html",
    "js/assets.js",
    "js/audio.js",
    "js/continue.js",
    "js/main.js",
    "js/portrait-camera.js",
    "js/render.js",
    "js/reward-bootstrap.js",
    "js/reward.js",
  ]);
});
