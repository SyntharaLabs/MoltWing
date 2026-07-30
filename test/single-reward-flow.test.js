import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("end screen exposes one ordinary AGI burn and X1X mint claim without a bonus chest", () => {
  const html = read("index.html");
  assert.equal((html.match(/id="reward-claim"/g) || []).length, 1);
  for (const required of [
    'id="level-reward"',
    'id="reward-preview"',
    'id="reward-result"',
    'id="reward-claim"',
    'id="reward-bench"',
  ]) assert.match(html, new RegExp(required));
  assert.doesNotMatch(html, /bonus-chest|bonus-token|X1X BONUS|DOUBLE REWARD|2× AGI|2× X1X/i);
});

test("wave briefing and victory copy present cores as a score-only 10x multiplier", () => {
  const main = read("js/main.js");
  assert.match(main, /COLLECT 30 X1X CORES · 10× WAVE SCORE!/);
  assert.match(main, /\$\{e\.x1xBonus\.multiplier\}× WAVE SCORE · \+\$\{e\.x1xBonus\.bonus\.toLocaleString\(\)\}/);
  assert.doesNotMatch(main, /PERFECT CORE WAVE BONUS EARNED/);
  assert.doesNotMatch(main, /DOUBLE REWARD|double reward|2× AGI|2× X1X/);
});

test("production bootstrap contains no Perfect Core, bonus API, or TX2 runtime path", () => {
  const bootstrap = read("js/reward-bootstrap.js");
  for (const forbidden of [
    "perfect-core-local-ui.js",
    "bonus-transaction.js",
    "bonus-api.js",
    "moltwing:bonus-recovery",
    "perfectCoreTest",
  ]) assert.equal(bootstrap.includes(forbidden), false, forbidden);
  assert.match(bootstrap, /importer\("\.\/reward\.js"\)/);
  assert.match(bootstrap, /importer\("\.\/continue\.js"\)/);
});

test("10x core collection remains a gameplay-only high-score multiplier", () => {
  const logic = read("js/logic.js");
  const main = read("js/main.js");
  for (const invariant of [
    "X1X_LEVEL_AVAILABLE = 34",
    "X1X_BONUS_THRESHOLD = 30",
    "X1X_SCORE_MULTIPLIER = 10",
    "settleX1xLevelBonus",
  ]) assert.equal(logic.includes(invariant), true, invariant);
  assert.match(main, /e\.x1xBonus = settleLevelX1x\(e\.score, e\.x1xLevel\)/);
  assert.match(main, /e\.score = e\.x1xBonus\.score/);
});
