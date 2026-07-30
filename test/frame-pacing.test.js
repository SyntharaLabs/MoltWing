import test from "node:test";
import assert from "node:assert/strict";
import {
  createRefreshTracker,
  observeRefreshFrameInPlace,
  cadenceRenderAlpha,
} from "../js/frame-pacing.js";

function feed(tracker, hz, count = 180, droppedEvery = 0) {
  const interval = 1000 / hz;
  for (let index = 0; index < count; index++) {
    const dropped = droppedEvery && index > 0 && index % droppedEvery === 0;
    observeRefreshFrameInPlace(tracker, dropped ? interval * 2 : interval);
  }
  return tracker;
}

test("refresh tracker detects common monitor cadences despite occasional dropped frames", () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    const tracker = feed(createRefreshTracker(), hz, 180, 37);
    assert.ok(Math.abs(tracker.hz - hz) <= 1, `${hz}Hz detected as ${tracker.hz}`);
    assert.ok(Math.abs(tracker.intervalMs - 1000 / hz) < 0.2);
  }
});

test("refresh tracker ignores hidden-tab stalls and implausible intervals", () => {
  const tracker = feed(createRefreshTracker(), 120, 90);
  const before = tracker.hz;
  for (const interval of [0, -1, NaN, 250, 1000]) observeRefreshFrameInPlace(tracker, interval);
  assert.equal(tracker.hz, before);
});

test("cadence-aware presentation keeps 60Hz current and uses exact interpolation elsewhere", () => {
  const step = 1 / 60;
  assert.equal(cadenceRenderAlpha(0, step, 60), 1);
  assert.equal(cadenceRenderAlpha(step / 2, step, 60), 1);
  for (const hz of [50, 72, 75, 90, 100, 120, 144, 165, 240]) {
    assert.equal(cadenceRenderAlpha(0, step, hz), 0, `${hz}Hz start`);
    assert.equal(cadenceRenderAlpha(step / 2, step, hz), 0.5, `${hz}Hz midpoint`);
    assert.equal(cadenceRenderAlpha(step, step, hz), 1, `${hz}Hz end`);
  }
});

test("cadence-aware presentation advances uniformly across complete refresh cycles", () => {
  const fixedHz = 60;
  const step = 1 / fixedHz;
  for (const hz of [50, 60, 72, 75, 90, 100, 120, 144, 165, 240]) {
    let accumulator = 0;
    let previous = 0;
    let current = 0;
    const positions = [];
    for (let frame = 0; frame < hz * 2; frame++) {
      accumulator += 1 / hz;
      while (accumulator + 1e-12 >= step) {
        previous = current;
        current += 1;
        accumulator -= step;
      }
      const alpha = cadenceRenderAlpha(accumulator, step, hz);
      positions.push(previous + (current - previous) * alpha);
    }
    const expected = fixedHz / hz;
    const deltas = positions.slice(9).map((position, index) => position - positions[index + 8]);
    const worstError = Math.max(...deltas.map(delta => Math.abs(delta - expected)));
    assert.ok(worstError < 1e-8, `${hz}Hz displacement error ${worstError}`);
  }
});

test("cadence-aware presentation is finite and clamped under timing spikes", () => {
  const step = 1 / 60;
  for (const alpha of [
    cadenceRenderAlpha(-1, step, 144),
    cadenceRenderAlpha(10, step, 144),
    cadenceRenderAlpha(NaN, step, NaN),
  ]) {
    assert.ok(Number.isFinite(alpha));
    assert.ok(alpha >= 0 && alpha <= 1);
  }
});
