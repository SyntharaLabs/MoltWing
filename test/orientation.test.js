import test from "node:test";
import assert from "node:assert/strict";
import { detectDeviceTiltLandscape, detectLandscape } from "../js/orientation.js";

test("wallet browser landscape is detected from a resized visual viewport", () => {
  assert.equal(detectLandscape({
    innerWidth: 390,
    innerHeight: 844,
    visualViewport: { width: 844, height: 390 },
    screen: { orientation: { type: "portrait-primary", angle: 0 } },
  }), true);
});

test("wallet browser landscape is detected from screen orientation even with stale viewport", () => {
  assert.equal(detectLandscape({
    innerWidth: 390,
    innerHeight: 844,
    screen: { orientation: { type: "landscape-primary", angle: 90 } },
  }), true);
});

test("legacy iOS orientation angle detects landscape", () => {
  assert.equal(detectLandscape({ innerWidth: 390, innerHeight: 844, orientation: -90 }), true);
});

test("genuine portrait remains blocked", () => {
  assert.equal(detectLandscape({
    innerWidth: 390,
    innerHeight: 844,
    visualViewport: { width: 390, height: 844 },
    screen: { orientation: { type: "portrait-primary", angle: 0 } },
    orientation: 0,
  }), false);
});

test("physical landscape tilt survives wallet WebViews with stale screen APIs", () => {
  assert.equal(detectDeviceTiltLandscape({ gamma: 72 }), true);
  assert.equal(detectDeviceTiltLandscape({ gamma: -68 }), true);
  assert.equal(detectDeviceTiltLandscape({ gamma: 8 }), false);
});