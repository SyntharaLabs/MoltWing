import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { W, H, backgroundThemePlacement } from "../js/logic.js";

const render = await readFile(new URL("../js/render.js", import.meta.url), "utf8");

test("archived full-scene theme placement remains seam-safe if reused outside the campaign", () => {
  for (const reducedMotion of [false, true]) {
    for (const distance of [0, 80, 240, 720, 1600]) {
      const placement = backgroundThemePlacement(distance, reducedMotion);
      assert.ok(placement.x <= 0);
      assert.ok(placement.x + placement.width >= W);
      assert.ok(placement.y <= 0);
      assert.ok(placement.y + placement.height >= H);
      assert.ok(Math.abs(placement.width / placement.height - 1672 / 941) < 1e-9);
    }
  }
});

test("all campaign levels use Wave 1's continuous seam-free environment stack", () => {
  const start = render.indexOf("function ie(");
  const end = render.indexOf("function ae(", start);
  const backgroundRenderer = render.slice(start, end);
  assert.doesNotMatch(backgroundRenderer, /backgroundThemePlacement/);
  assert.match(backgroundRenderer, /backgroundPlateFor\(t\.assets\.background, stages\[slot\]\)/, "later waves draw cached world plates");
  assert.match(render, /new Map\(Object\.entries\(background\.themes \|\| \{\}\)\)/);
  assert.match(backgroundRenderer, /K\(slot, campaignTime, t\.reducedMotion\)/);
  assert.match(backgroundRenderer, /V\(campaignDistance/);
  assert.match(backgroundRenderer, /ae\(e, t, campaignDistance, campaignTime, level\)/);
});
