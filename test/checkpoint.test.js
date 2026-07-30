import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { createLevelCheckpoint, restoreLevelCheckpoint } from "../js/checkpoint.js";

test("wave-start checkpoint preserves the canonical level and copies run state", () => {
  const state = {
    score: 18250,
    enemiesDestroyed: 41,
    damageTaken: 3,
    livesLost: 1,
    encounteredTypes: ["rift-manta", "phase-halo"],
    progression: {
      level: 3,
      bossesDefeated: 2,
      furthestLevel: 3,
    },
    player: {
      upgrades: ["spread", "missile"],
      shards: 6,
      maxHp: 7,
      hp: 5,
      lives: 2,
      shieldCell: true,
      weaponBoost: "spread",
      weaponBoostTime: 4.5,
    },
    chain: {
      kills: 0,
      remaining: 0,
      multiplier: 1,
      maxChain: 14,
      maxMultiplier: 2.5,
    },
  };

  const checkpoint = createLevelCheckpoint(state);
  state.score = 99999;
  state.progression.level = 1;
  state.player.shards = 99;
  state.player.upgrades.push("laser");
  state.encounteredTypes.push("orbit-razor");

  const restored = restoreLevelCheckpoint(checkpoint);
  assert.equal(restored.progression.level, 3);
  assert.equal(restored.score, 18250);
  assert.equal(restored.player.shards, 6);
  assert.deepEqual(restored.player.upgrades, ["spread", "missile"]);
  assert.deepEqual(restored.encounteredTypes, ["rift-manta", "phase-halo"]);
  assert.equal(restored.chain.maxChain, 14);
});

test("restoring a checkpoint returns a fresh copy each time", () => {
  const checkpoint = createLevelCheckpoint({
    score: 0,
    enemiesDestroyed: 0,
    damageTaken: 0,
    livesLost: 0,
    encounteredTypes: [],
    progression: { level: 2, bossesDefeated: 1, furthestLevel: 2 },
    player: {
      upgrades: ["spread"], shards: 2, maxHp: 5, hp: 5, lives: 3,
      shieldCell: false, weaponBoost: null, weaponBoostTime: 0,
    },
    chain: { kills: 0, remaining: 0, multiplier: 1, maxChain: 8, maxMultiplier: 2 },
  });
  const first = restoreLevelCheckpoint(checkpoint);
  first.player.upgrades.push("laser");
  first.progression.level = 9;
  const second = restoreLevelCheckpoint(checkpoint);
  assert.deepEqual(second.player.upgrades, ["spread"]);
  assert.equal(second.progression.level, 2);
});

test("R has no gameplay binding or restart instruction", async () => {
  const main = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const render = await readFile(new URL("../js/render.js", import.meta.url), "utf8");
  assert.doesNotMatch(main, /KeyR|restartCurrentWave|captureLevelCheckpoint/);
  assert.doesNotMatch(html, /<strong>RESTART<\/strong>|<kbd>R<\/kbd>/);
  assert.doesNotMatch(render, /R TO RESTART/);
  assert.match(html, /<button id="restart">RESTART RUN<\/button>/);
});
