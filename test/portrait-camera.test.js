import test from "node:test";
import assert from "node:assert/strict";
import {
  portraitCameraLeft,
  portraitHudData,
  syncPortraitHud,
} from "../js/portrait-camera.js";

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

test("portrait HUD exposes and renders boss health above the clipped game canvas", () => {
  const state = {
    score: 12345,
    progression: { level: 7 },
    x1xLevel: { collected: 19, threshold: 30 },
    dash: { charge: 1 },
    boss: {
      name: "FOLD HARVESTER",
      hp: 375,
      maxHp: 750,
      phase: 2,
    },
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
  };
  assert.deepEqual(portraitHudData(state).boss, {
    name: "FOLD HARVESTER",
    hp: "375/750",
    percent: "50%",
    ratio: 0.5,
    phase: 2,
  });

  const calls = [];
  const context = {
    fillStyle: "",
    font: "",
    textAlign: "",
    textBaseline: "",
    setTransform() {},
    clearRect() {},
    fillRect(x, y, width, height) {
      calls.push({ type: "rect", color: this.fillStyle, x, y, width, height });
    },
    fillText(text, x, y) {
      calls.push({ type: "text", color: this.fillStyle, text, x, y });
    },
  };
  const hud = {
    width: 780,
    height: 168,
    getContext: () => context,
  };
  const view = { matchMedia: () => ({ matches: true }) };

  assert.equal(syncPortraitHud(state, hud, view), true);
  assert.ok(calls.some((call) => call.type === "text" && call.text === "BOSS W7"));
  assert.ok(calls.some((call) => call.type === "text" && call.text === "50%"));
  assert.ok(calls.some((call) =>
    call.type === "rect" &&
    call.x === 0 &&
    call.y === 80 &&
    call.width === 195 &&
    call.height === 4
  ));
});
