import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { mapJoystickPointer } from "../js/touch-controls.js";

const root = resolve(import.meta.dirname, "..");
const compact = (value) => value.replace(/\s+/g, "");

test("portrait joystick derives its vector and knob travel from live geometry", () => {
  const rect = { left: 20, top: 100, width: 108, height: 108 };
  const knob = { width: 46, height: 46 };

  assert.deepEqual(mapJoystickPointer(rect, { clientX: 74, clientY: 154 }, knob), {
    x: 0, y: 0, translateX: 0, translateY: 0,
  });
  assert.deepEqual(mapJoystickPointer(rect, { clientX: 76, clientY: 154 }, knob), {
    x: 0, y: 0, translateX: 0, translateY: 0,
  });

  const right = mapJoystickPointer(rect, { clientX: 200, clientY: 154 }, knob);
  assert.equal(right.x, 1);
  assert.equal(right.y, 0);
  assert.equal(right.translateX, 29);
  assert.equal(right.translateY, 0);

  const diagonal = mapJoystickPointer(rect, { clientX: 200, clientY: 280 }, knob);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(diagonal.translateX, diagonal.translateY) - 29) < 1e-9);
});

test("portrait controls use larger separated thumb targets without changing handheld landscape", async () => {
  const css = compact(await readFile(resolve(root, "css/controls.css"), "utf8"));
  assert.match(css, /grid-template-rows:44pxminmax\(0,1fr\)148px/);
  assert.match(css, /#touch\{[^}]*height:148px[^}]*padding:14pxmax\(20px,env\(safe-area-inset-right\)\)16pxmax\(20px,env\(safe-area-inset-left\)\)/);
  assert.match(css, /#stick\{width:108px;height:108px;touch-action:none\}/);
  assert.match(css, /#sticki\{width:46px;height:46px;left:50%;top:50%;margin:-23px00-23px\}/);
  assert.match(css, /\.touch-actions\{gap:10px\}/);
  assert.match(css, /\.touch-actionsbutton\{width:64px;height:64px;touch-action:none[^}]*\}/);
  assert.match(css, /\.touch-actions#touchMissile\{width:60px;height:60px\}/);
  assert.match(css, /\.touch-actions#touchBoost\{width:64px;height:64px\}/);
  assert.match(css, /\.touch-actions#touchFire\{width:76px;height:76px/);
  assert.match(css, /#touch\{[^}]*-webkit-user-select:none[^}]*user-select:none[^}]*-webkit-touch-callout:none[^}]*-webkit-tap-highlight-color:transparent/);
  assert.match(css, /\.touch-actionsbutton\{[^}]*touch-action:none[^}]*-webkit-user-select:none[^}]*user-select:none/);
  assert.match(css, /html\.handheld-landscape#touch\{display:none!important\}/);
});

test("iPhone hold-to-fire suppresses selection and copy callouts", async () => {
  const main = compact(await readFile(resolve(root, "js/main.js"), "utf8"));
  assert.match(main, /for\(consteventNameof\["contextmenu","selectstart","dragstart"\]\)/);
  assert.match(main, /touchDeck\.addEventListener\(eventName,\(event\)=>event\.preventDefault\(\)\)/);
});

test("touch tracking uses pointer capture and mobile performance only bounds transient particles", async () => {
  const main = compact(await readFile(resolve(root, "js/main.js"), "utf8"));
  assert.match(main, /mapJoystickPointer\(a,t,Je\.getBoundingClientRect\(\)\)/);
  assert.match(main, /L\.hasPointerCapture\?\.\(t\.pointerId\)/);
  assert.match(main, /L\.onlostpointercapture\s*=\s*tt/);
  assert.match(main, /constmobileVisualBudget=matchMedia\("\(max-width:700px\)"\)\.matches/);
  assert.match(main, /Se=mobileVisualBudget\?210:260/);
  assert.match(main, /Ca\s*=\s*180/);
  assert.match(main, /Ze\s*=\s*80/);
});
