import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../js/main.js", import.meta.url), "utf8");

test("runtime imports deterministic Dash and shared aim primitives", () => {
  assert.match(main, /from "\.\/dash\.js\?v=arcade-combo-v20"/);
  assert.match(main, /createDashState/);
  assert.match(main, /beginDashInPlace/);
  assert.match(main, /advanceDashInPlace/);
  assert.match(main, /collectDashPathHits/);

  assert.match(main, /dashBossDamage/);
  assert.match(main, /dashIsSafe/);
  assert.match(main, /from "\.\/aim\.js"/);
  assert.match(main, /createAimState/);
  assert.match(main, /advanceAimFromStickInPlace/);
  assert.match(main, /setAimFromPointerInPlace/);
});

test("new runs and level transitions reset Dash and aim state", () => {
  assert.match(main, /dash:\s*createDashState\(1\)/);
  assert.match(main, /aim:\s*createAimState\(/);
  assert.match(main, /resetDashForLevelInPlace\(e\.dash, e\.progression\.level\)/);
  assert.match(main, /resetAimFromPlayerInPlace\(e\.aim, e\.player/);
});

test("mouse motion updates aim only and F or Y creates a one-shot Dash request", () => {
  assert.match(main, /pointermove[\s\S]*?setAimFromPointerInPlace\(e\.aim, event/);
  assert.match(main, /t\.code === "KeyF"/);
  assert.match(main, /!t\.repeat/);
  assert.match(main, /gamepadFrame\.dashPressed/);
  assert.match(main, /dashRequested = true/);
  assert.doesNotMatch(main, /setAimFromPointerInPlace[\s\S]{0,160}p\.(?:x|y)\s*=/);
});

test("Dash sweep uses canonical enemy deaths, bounded canonical boss damage, and no hazard destruction", () => {
  assert.match(main, /collectDashPathHits\(active\.start, active\.end, e\.enemies\)/);
  assert.match(main, /enemy\.hp = 0;\s*emitDashImpact\(enemy,[^;]+;\s*Ba\(enemy, "dash"\)/);
  assert.match(main, /Mt\(e\.boss, dashBossDamage\(e\.boss\)\)/);
  assert.doesNotMatch(main, /collectDashPathHits\([^\n]*e\.hazards/);
});

test("Dash movement advances in the simulation and only its brief safety window suppresses collisions", () => {
  assert.match(main, /advanceDashInPlace\(a\.dash, r, t\)/);
  assert.match(main, /t\.status === "playing" && !dashIsSafe\(t\.dash\)/);
});

test("live Dash obeys the visible cursor without a hidden enemy-target override", () => {
  assert.match(main, /beginDashInPlace\(e\.dash, e\.player, e\.aim,/);
  assert.doesNotMatch(main, /selectNearestDashTarget/);
  assert.doesNotMatch(main, /NO DASH TARGET/);
});
