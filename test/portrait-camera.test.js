import test from "node:test";
import assert from "node:assert/strict";
import { portraitCameraLeft, portraitHudData } from "../js/portrait-camera.js";

test("portrait camera keeps the player near the left action anchor", () => {
  assert.equal(portraitCameraLeft(100), 0);
  assert.equal(portraitCameraLeft(400), 280);
  assert.equal(portraitCameraLeft(900), 498);
});

test("portrait camera is finite and clamped for missing or invalid player positions", () => {
  assert.equal(portraitCameraLeft(undefined), 0);
  assert.equal(portraitCameraLeft(Number.NaN), 0);
  assert.equal(portraitCameraLeft(-100), 0);
});

test("portrait HUD exposes every essential phone-scale status without desktop pixel copying", () => {
  assert.deepEqual(portraitHudData({
    score: 12345,
    progression: { level: 7 },
    x1xLevel: { collected: 19, threshold: 30 },
    dash: { charge: 1 },
    player: {
      hp: 4,
      maxHp: 5,
      lives: 2,
      boostEnergy: 0.625,
      missileAmmo: 14,
      upgrades: ["spread", "missile"],
      weaponBoost: null,
      weaponBoostTime: 0,
    },
  }), {
    score: "012345",
    wave: "7",
    hull: "4/5",
    hullRatio: 0.8,
    ships: "2",
    cores: "19/30",
    boost: "63%",
    boostRatio: 0.625,
    weapon: "SPREAD",
    missiles: "M 14",
    dash: "READY",
  });
});
