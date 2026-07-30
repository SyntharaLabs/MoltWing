import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = async (path) => readFile(resolve(root, path), "utf8");

test("charged mobile Dash targets one direct gameplay touch without a cursor confirmation", async () => {
  const main = await source("js/main.js");
  assert.match(main, /mobileDirectDash:\s*mobileVisualBudget/);
  assert.match(main, /function requestTouchDash\(event\)/);
  assert.match(main, /event\.pointerType !== "touch" \|\| !e\.mobileDirectDash/);
  assert.match(main, /e\.dash\?\.charge <= 0/);
  assert.match(main, /setAimFromPointerInPlace\(e\.aim, event, xe\.getBoundingClientRect\(\), \{/);
  assert.match(main, /e\.aim\.source = "touch"/);
  assert.match(main, /dashRequested = true/);
  assert.match(main, /if \(requestTouchDash\(event\)\) return/);
});

test("mobile never renders the floating Dash cursor", async () => {
  const render = await source("js/render.js");
  assert.match(render, /!e\.mobileDirectDash[\s\S]{0,120}drawAimCrosshair/);
});

test("desktop mouse and controller Dash paths remain unchanged", async () => {
  const main = await source("js/main.js");
  assert.match(main, /event\.pointerType !== "mouse"/);
  assert.match(main, /event\.button === 0\) p\.fire = active/);
  assert.match(main, /event\.button === 2\) p\.missile = active/);
  assert.match(main, /gamepadFrame\.dashPressed[\s\S]{0,120}dashRequested = true/);
});
