import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  combineGameInput,
  createGamepadInput,
  readGamepadFrame,
} from "../js/gamepad.js";

function buttons(pressed = []) {
  return Array.from({ length: 18 }, (_, index) => ({
    pressed: pressed.includes(index),
    value: pressed.includes(index) ? 1 : 0,
  }));
}

test("standard gamepad maps left stick and common action buttons", () => {
  const pad = {
    connected: true,
    id: "MSI Claw compatible controller",
    mapping: "standard",
    axes: [0.75, -0.5, 0.8, -0.6],
    buttons: buttons([0, 2, 3, 4]),
  };

  const frame = readGamepadFrame([pad]);

  assert.equal(frame.connected, true);
  assert.equal(frame.id, pad.id);
  assert.equal(frame.x, 0.75);
  assert.equal(frame.y, -0.5);
  assert.equal(frame.fire, true);
  assert.equal(frame.missile, true);
  assert.equal(frame.boost, true);
  assert.equal(frame.aimX, 0.8);
  assert.equal(frame.aimY, -0.6);
  assert.equal(frame.dashHeld, true);
});

test("right-stick dead-zone prevents crosshair drift without affecting the left stick", () => {
  const frame = readGamepadFrame([{
    connected: true,
    mapping: "standard",
    axes: [0.7, -0.4, 0.19, -0.19],
    buttons: buttons([]),
  }]);
  assert.equal(frame.x, 0.7);
  assert.equal(frame.y, -0.4);
  assert.equal(frame.aimX, 0);
  assert.equal(frame.aimY, 0);
});

test("active controller wins when another connected controller is idle", () => {
  const idle = {
    connected: true,
    id: "Idle controller",
    mapping: "standard",
    index: 0,
    axes: [0, 0],
    buttons: buttons([]),
  };
  const active = {
    connected: true,
    id: "Active controller",
    mapping: "standard",
    index: 1,
    axes: [-0.8, 0.25],
    buttons: buttons([0]),
  };

  const frame = readGamepadFrame([idle, active]);

  assert.equal(frame.index, 1);
  assert.equal(frame.x, -0.8);
  assert.equal(frame.fire, true);
});

test("generic DirectInput hat axis and alternate Menu button are supported", () => {
  const axes = Array(10).fill(0);
  axes[9] = -0.428571;
  const pad = {
    connected: true,
    id: "Generic USB Joystick",
    mapping: "",
    axes,
    buttons: buttons([8]),
  };

  const frame = readGamepadFrame([pad]);

  assert.equal(frame.x, 1);
  assert.equal(frame.y, 0);
  assert.equal(frame.pausePressed, true);
});

test("active controller remains selected after its controls return to neutral", () => {
  const idle = {
    connected: true,
    id: "Player 1 idle",
    mapping: "standard",
    index: 0,
    axes: [0, 0],
    buttons: buttons([]),
  };
  const selected = {
    connected: true,
    id: "Player 2 active",
    mapping: "standard",
    index: 1,
    axes: [0.7, 0],
    buttons: buttons([]),
  };
  let current = [idle, selected];
  const input = createGamepadInput(() => current);

  assert.equal(input.poll().index, 1);

  current = [idle, { ...selected, axes: [0, 0] }];
  assert.equal(input.poll().index, 1);
});

test("dead-zone suppresses stick drift while the D-pad remains available", () => {
  const pad = {
    connected: true,
    id: "Handheld controller",
    mapping: "standard",
    axes: [0.08, -0.04, 0, 0],
    buttons: buttons([13, 15]),
  };

  const frame = readGamepadFrame([pad]);

  assert.equal(frame.x, 1);
  assert.equal(frame.y, 1);
});

test("Start and confirm actions fire once per button press", () => {
  let current = [{ connected: true, axes: [0, 0], buttons: buttons([9]) }];
  const input = createGamepadInput(() => current);

  assert.equal(input.poll().pausePressed, true);
  assert.equal(input.poll().pausePressed, false);

  current = [{ connected: true, axes: [0, 0], buttons: buttons([]) }];
  assert.equal(input.poll().pausePressed, false);

  current = [{ connected: true, axes: [0, 0], buttons: buttons([9]) }];
  const nextPress = input.poll();
  assert.equal(nextPress.pausePressed, true);
  assert.equal(nextPress.confirmPressed, true);
});

test("Y Dash action fires once per press instead of repeating while held", () => {
  let current = [{ connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: buttons([3]) }];
  const input = createGamepadInput(() => current);
  assert.equal(input.poll().dashPressed, true);
  assert.equal(input.poll().dashPressed, false);
  current = [{ connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: buttons([]) }];
  assert.equal(input.poll().dashPressed, false);
  current = [{ connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: buttons([3]) }];
  assert.equal(input.poll().dashPressed, true);
});

test("controller input adds to existing keyboard and touch controls", () => {
  const combined = combineGameInput(
    { x: 1, y: 0, fire: false, missile: true, boost: false },
    { x: -0.25, y: 0.5, fire: true, missile: false, boost: true },
  );

  assert.deepEqual(combined, {
    x: 0.75,
    y: 0.5,
    fire: true,
    missile: true,
    boost: true,
  });
});

test("live browser loop polls and consumes additive gamepad input", async () => {
  const source = await readFile(new URL("../js/main.js", import.meta.url), "utf8");

  assert.match(source, /from "\.\/gamepad\.js"/);
  assert.match(source, /createGamepadInput\(\(\) => navigator\.getGamepads\?\.\(\) \|\| \[\]\)/);
  assert.match(source, /gamepadInput\.poll\(\)/);
  assert.match(source, /combineGameInput\(/);
  assert.match(source, /__moltwingGamepad/);
});
