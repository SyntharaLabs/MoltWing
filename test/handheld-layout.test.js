import test from "node:test";
import assert from "node:assert/strict";
import { installHandheldLayout, isHandheldLandscape } from "../js/handheld-layout.js";

function environment({ width = 1280, height = 720, screenWidth = 1920, screenHeight = 1080, touch = 0, gamepads = [] } = {}) {
  const classes = new Set();
  const listeners = new Map();
  const root = {
    innerWidth: width,
    innerHeight: height,
    screen: { width: screenWidth, height: screenHeight },
    navigator: { maxTouchPoints: touch, getGamepads: () => gamepads },
    document: { documentElement: { classList: {
      toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); },
      contains(name) { return classes.has(name); },
    } } },
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name) { listeners.delete(name); },
  };
  return { root, classes, listeners };
}

test("MSI Claw remains handheld when Brave reports a fine primary pointer", () => {
  const { root } = environment({ touch: 10 });
  assert.equal(isHandheldLandscape(root), true);
});

test("a connected gamepad identifies a compact landscape handheld without touch inference", () => {
  const { root } = environment({ gamepads: [{ id: "MSI Controller" }] });
  assert.equal(isHandheldLandscape(root), true);
});

test("ordinary desktops and large touchscreen workstations retain desktop layout", () => {
  assert.equal(isHandheldLandscape(environment().root), false);
  assert.equal(isHandheldLandscape(environment({ touch: 10, screenWidth: 3200, screenHeight: 2000 }).root), false);
});

test("portrait touch devices retain the dedicated phone layout", () => {
  assert.equal(isHandheldLandscape(environment({ width: 390, height: 844, screenWidth: 390, screenHeight: 844, touch: 10 }).root), false);
});

test("installed detection toggles the handheld class as the viewport rotates", () => {
  const { root, classes, listeners } = environment({ touch: 10 });
  const installed = installHandheldLayout(root);
  assert.equal(classes.has("handheld-landscape"), true);
  root.innerWidth = 390;
  root.innerHeight = 844;
  listeners.get("resize")();
  assert.equal(classes.has("handheld-landscape"), false);
  installed.destroy();
  assert.equal(listeners.size, 0);
});