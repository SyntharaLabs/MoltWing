import test from "node:test";
import assert from "node:assert/strict";
import {
  AIM_STICK_SPEED,
  createAimState,
  resetAimFromPlayerInPlace,
  pointerToWorldAim,
  advanceAimFromStickInPlace,
} from "../js/aim.js";

const bounds = { left: 0, right: 1138, top: 0, bottom: 540 };

test("crosshair begins ahead of the player and clamps inside the combat view", () => {
  assert.deepEqual(createAimState({ x: 100, y: 270 }, bounds), {
    x: 320,
    y: 270,
    source: "default",
    active: false,
  });
  const aim = createAimState({ x: 1100, y: 530 }, bounds);
  assert.equal(aim.x, 1138);
  assert.equal(aim.y, 530);
  assert.equal(resetAimFromPlayerInPlace(aim, { x: 200, y: 100 }, bounds), aim);
  assert.deepEqual(aim, { x: 420, y: 100, source: "default", active: false });
});

test("mouse pointer maps through the canvas rectangle into world coordinates without steering", () => {
  const point = pointerToWorldAim(
    { clientX: 500, clientY: 250 },
    { left: 0, top: 0, width: 1000, height: 500 },
    bounds,
  );
  assert.deepEqual(point, { x: 569, y: 270 });
  const transformed = pointerToWorldAim(
    { clientX: 200, clientY: 200 },
    { left: -300, top: 50, width: 1200, height: 600 },
    bounds,
  );
  assert.ok(Math.abs(transformed.x - 474.1666666666667) < 1e-9);
  assert.equal(transformed.y, 135);
});

test("right stick moves the visible crosshair, retains neutral position, and clamps to bounds", () => {
  assert.equal(AIM_STICK_SPEED, 440);
  const aim = { x: 300, y: 270, source: "default", active: false };
  assert.equal(advanceAimFromStickInPlace(aim, { x: 1, y: -0.5 }, 0.25, bounds), true);
  assert.deepEqual(aim, { x: 410, y: 215, source: "controller", active: true });
  const retained = { ...aim };
  assert.equal(advanceAimFromStickInPlace(aim, { x: 0, y: 0 }, 1, bounds), false);
  assert.deepEqual(aim, retained);
  advanceAimFromStickInPlace(aim, { x: 1, y: -1 }, 10, bounds);
  assert.equal(aim.x, 1138);
  assert.equal(aim.y, 0);
});
