import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
const render = await readFile(new URL("../js/render.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const controls = await readFile(new URL("../css/controls.css", import.meta.url), "utf8");

test("canonical enemy death handler schedules at most two deterministic Dash pickups", () => {
  assert.match(main, /shouldDropDashPickupInPlace\(e\.dash, e\.enemiesDestroyed\)/);
  assert.match(main, /A\([^\n]+,[^\n]+, "dash"/);
});

test("charged players cannot consume or waste a second Dash pickup", () => {
  const grant = main.indexOf('n.type === "dash" && !grantDashInPlace(e.dash)');
  const consume = main.indexOf("n.dead = 1", grant);
  assert.ok(grant >= 0, "Dash collection guard exists");
  assert.ok(consume > grant, "pickup is consumed only after a successful non-stacking grant");
  assert.match(main, /DASH CHARGED · Y \/ F/);
});

test("Dash pickup uses transparent electrical art without a tinted sprite rectangle", () => {
  const start = render.indexOf("function drawDashPickup");
  const end = render.indexOf("function drawAimCrosshair", start);
  const pickupRenderer = render.slice(start, end);
  assert.ok(start >= 0 && end > start, "dedicated Dash renderer exists");
  assert.match(render, /function createDashPickupTexture/);
  assert.match(render, /const dashPickupTexture = createDashPickupTexture\(\)/);
  assert.match(pickupRenderer, /drawImage\(dashPickupTexture/);
  assert.doesNotMatch(pickupRenderer, /source-atop|fillRect/);
  assert.doesNotMatch(render.slice(render.indexOf('i.type === "dash"')), /e\.assets\.pickups\["shield-cell"\]/);
  assert.match(render, /#ffe45b/);
  assert.match(render, /#fff39a/);
});

test("HUD exposes a visible READY or EMPTY Dash charge state", () => {
  assert.match(render, /DASH READY/);
  assert.match(render, /DASH EMPTY/);
  assert.match(render, /t\.dash\?\.charge/);
});

test("a yellow electrical field surrounds the player only while Dash is charged", () => {
  assert.match(render, /function createDashPlayerFieldTexture/);
  assert.match(render, /const dashPlayerFieldTexture = createDashPlayerFieldTexture\(\)/);
  assert.match(render, /function ne\([^)]*dashReady = false\)/);
  assert.match(render, /if \(dashReady\)[\s\S]*?drawImage\(dashPlayerFieldTexture/);
  assert.match(render, /ne\(l, e\.player, a, e\.assets, e\.muzzle, t, e\.dash\?\.charge > 0\)/);
  const playerStart = render.indexOf("function ne(");
  const heroDraw = render.indexOf("e.drawImage(n, h.dx", playerStart);
  const dashField = render.indexOf("e.drawImage(dashPlayerFieldTexture", playerStart);
  assert.ok(dashField > playerStart && dashField < heroDraw, "charged field renders around and behind the hero");
});

test("control rail exposes Dash on controller and keyboard without replacing existing actions", () => {
  assert.match(html, /<strong>DASH<\/strong>[\s\S]*?<kbd>Y<\/kbd>[\s\S]*?<small>F KEY/);
  assert.match(controls.replace(/\s+/g, ""), /#controls-rail\{[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  for (const action of ["MOVE", "FIRE", "BOOST", "MISSILES", "PAUSE / CONFIRM"])
    assert.ok(html.includes(`<strong>${action}</strong>`), action);
});

test("shared cursor automatically gets an acquisition pulse and drives the visible electric Dash path", () => {
  assert.match(render, /function drawAimCrosshair\(context, aim, dashReady, time, attention = 0\)/);
  assert.match(render, /attentionPulse/);
  assert.match(render, /dashReady \? "#ffe45b"/);
  assert.match(render, /e\.aim && drawAimCrosshair\(l, e\.aim, e\.dash\?\.charge > 0, a, e\.dash\?\.attentionRemaining \|\| 0\)/);
  const cursorStart = render.indexOf("function drawAimCrosshair");
  const cursorEnd = render.indexOf("function createShieldFieldTexture", cursorStart);
  const cursorRenderer = render.slice(cursorStart, cursorEnd);
  assert.match(cursorRenderer, /arc\([^)]*attention/);
  assert.doesNotMatch(cursorRenderer, /createRadialGradient|shadowBlur/);
  assert.match(main, /emitDashTrail\(active\.start, active\.end\)/);
  assert.match(render, /i\.kind === "dash-electric"/);
});
