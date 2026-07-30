import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { W, H, authoredRightEdgeX, hostileCanAttack } from "../js/logic.js";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const controls = fs.readFileSync(new URL("../css/controls.css", import.meta.url), "utf8");
const style = fs.readFileSync(new URL("../css/style.css", import.meta.url), "utf8");
const main = fs.readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
const render = fs.readFileSync(new URL("../js/render.js", import.meta.url), "utf8");

const compact = (value) => value.replace(/\s+/g, "");

test("logical stage is true 16:9 without changing the 540px combat height or 100px HUD", () => {
  assert.equal(H, 540);
  assert.equal(W, 1138);
  assert.match(html, /canvas id="game" width="2276" height="1280"/);
});

test("desktop and handheld cabinets size the true 16:9 stage without stretching", () => {
  const css = compact(`${style}\n${controls}`);
  assert.match(css, /main\{[^}]*aspect-ratio:16\/9/);
  assert.match(css, /#cabinetmain\{[^}]*aspect-ratio:16\/9/);
  assert.match(css, /html\.handheld-landscape#cabinetmain\{[^}]*aspect-ratio:16\/9/);
  assert.doesNotMatch(css, /#cabinetmain\{[^}]*aspect-ratio:3\/2/);
});

test("physical handheld rails overlay instead of shrinking the 16:9 game viewport", () => {
  const css = compact(controls);
  assert.doesNotMatch(
    css,
    /html\.handheld-landscape#cabinetmain\{[^}]*100dvh-116px/,
  );
  assert.match(
    css,
    /html\.handheld-landscape#cabinetmain\{[^}]*width:min\(100vw,calc\(100dvh\*1\.778125\)\)/,
  );
  assert.match(css, /html\.handheld-landscape#top-rail\{[^}]*position:absolute/);
  assert.match(css, /html\.handheld-landscape#controls-rail\{[^}]*position:absolute/);
});

test("authored offscreen positions retain their distance from the wider right edge", () => {
  assert.equal(authoredRightEdgeX(960), W);
  assert.equal(authoredRightEdgeX(1000), W + 40);
  assert.equal(authoredRightEdgeX(1160), W + 200);
});

test("portrait CSS shows 640 of 1138 logical pixels without squeezing the widescreen canvas", () => {
  const css = compact(controls);
  assert.match(css, /#cabinetmain#game\{[^}]*width:177\.8125%/);
});

test("only incoming encounter enemies and pickups translate from the authored right edge", () => {
  assert.match(main, /authoredRightEdgeX as incomingX/);
  assert.match(main, /function spawnIncomingEnemy\([^)]*\)[\s\S]{0,180}incomingX\(/);
  assert.match(main, /function spawnIncomingPickup\([^)]*\)[\s\S]{0,180}incomingX\(/);
  assert.match(main, /function k\([^)]*\)[\s\S]{0,120}spawnIncomingEnemy\(/);
  assert.match(main, /phaseEntries[\s\S]{0,420}spawnIncomingEnemy\(/);
  assert.match(main, /copiedHp[\s\S]{0,220}f\(entry\.baseType, campaignEntryX\(entry\.x\)/);
  assert.match(main, /for \(const i of va\([^)]*\)\)[\s\S]{0,80}\bf\(i\.type, i\.x, i\.y/);
});

test("hostile readability uses the new right edge so encounter timing stays unchanged", () => {
  const enemy = { x: W - 50, y: 100, w: 34, h: 34, readableW: 100 };
  assert.equal(hostileCanAttack(enemy), true);
  enemy.x = W - 49;
  assert.equal(hostileCanAttack(enemy), false);
});

test("landscape overlays center from W rather than the authored 480px center", () => {
  assert.match(render, /pauseCenterX = portraitPause \? e\.portraitCameraLeft \+ 320 : c \/ 2/);
  assert.match(render, /R\(l, e\.bannerText, c \/ 2,/);
  assert.match(render, /announcementCenterX = portraitAnnouncement \? t\.portraitCameraLeft \+ 320 : c \/ 2/);
});
