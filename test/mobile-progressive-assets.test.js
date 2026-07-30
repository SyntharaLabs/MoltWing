import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadInitialAssets, loadDeferredAssets } from "../js/assets.js";

const root = resolve(import.meta.dirname, "..");

test("mobile initial art is the complete Wave 1 inventory and later authored worlds hydrate in place", async () => {
  const oldFetch = globalThis.fetch;
  const oldImage = globalThis.Image;
  const requested = [];
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => JSON.parse(await readFile(resolve(root, url), "utf8")),
  });
  globalThis.Image = class {
    constructor() { this.naturalWidth = 1; this.naturalHeight = 1; }
    set src(value) {
      this._src = value;
      requested.push(value);
      queueMicrotask(() => this.onload?.());
    }
    get src() { return this._src; }
  };

  try {
    const initial = await loadInitialAssets();
    assert.equal(requested.length, 46);
    assert.equal(requested.some((path) => path.startsWith("assets/waves/")), false);
    assert.equal(initial.hero.every(Boolean), true);
    assert.equal(initial.background.acts.every(({ plate }) => Boolean(plate)), true);
    assert.equal(Object.entries(initial.manifest.enemies).every(([type]) => initial.enemies[type].every(Boolean)), true);
    assert.deepEqual(initial.enemies.interceptor, [], "future enemy families must not contain undefined image placeholders");
    assert.deepEqual(initial.waveBosses["forge-regent"], [], "future boss families must remain empty until hydration");

    const full = await loadDeferredAssets(initial);
    assert.equal(full, initial, "deferred hydration preserves the live game-state reference");
    assert.equal(new Set(requested).size, 106);
    assert.equal(Object.values(full.waveBosses).flat().every(Boolean), true);
    assert.equal(Object.values(full.background.themes).every(Boolean), true);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.Image = oldImage;
  }
});
