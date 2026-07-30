import test from "node:test";
import assert from "node:assert/strict";
import {

  DASH_DURATION,
  DASH_MAX_GRANTS,
  DASH_DROP_KILLS,
  DASH_PATH_PADDING,
  DASH_AIM_ATTENTION,
  createDashState,
  grantDashInPlace,
  resetDashForLevelInPlace,
  dashDirection,

  beginDashInPlace,
  advanceDashInPlace,
  dashIsSafe,
  dashPathHitsEntity,
  collectDashPathHits,
  dashBossDamage,
  shouldDropDashPickupInPlace,
} from "../js/dash.js";

test("Dash stops at the cursor and sweeps every aligned enemy on that player-authored path", () => {
  const player = { x: 100, y: 200 };
  const enemies = [
    { id: "beyond-cursor", x: 340, y: 202, w: 34, h: 30, hp: 3 },
    { id: "row-one", x: 145, y: 200, w: 34, h: 30, hp: 3 },
    { id: "row-two", x: 205, y: 200, w: 34, h: 30, hp: 3 },
    { id: "off-row", x: 225, y: 330, w: 34, h: 30, hp: 3 },
    { id: "protected", x: 150, y: 200, w: 34, h: 30, hp: 3, protectedBy: "warden" },
    { id: "dead", x: 130, y: 200, w: 34, h: 30, hp: 0 },
  ];
  const state = createDashState(1);
  grantDashInPlace(state);
  const active = beginDashInPlace(state, player, { x: 220, y: 200 }, { left: 20, right: 1118, top: 68, bottom: 472 });
  assert.deepEqual(active.end, { x: 220, y: 200 }, "a cursor inside maximum range is the exact destination");
  assert.deepEqual(
    collectDashPathHits(active.start, active.end, enemies).map((enemy) => enemy.id),
    ["row-one", "row-two", "protected"],
    "the shared swept path reaches aligned enemies but not targets beyond the cursor",
  );
});

test("Dash crosses the full combat view to a distant cursor and crushes the entire enemy line", () => {
  const player = { x: 100, y: 240 },
    cursor = { x: 800, y: 240 },
    enemies = [
      { id: "front", x: 260, y: 240, w: 34, h: 30, hp: 3 },
      { id: "middle", x: 510, y: 242, w: 34, h: 30, hp: 3 },
      { id: "cursor-row", x: 775, y: 238, w: 34, h: 30, hp: 3 },
      { id: "off-line", x: 520, y: 340, w: 34, h: 30, hp: 3 },
    ],
    state = createDashState(1);
  grantDashInPlace(state);
  const active = beginDashInPlace(state, player, cursor, {
    left: 20, right: 1118, top: 68, bottom: 472,
  });
  assert.deepEqual(active.end, cursor, "the old short-burst cap must not truncate cursor travel");
  assert.equal(active.end.x - active.start.x, 700);
  assert.deepEqual(
    collectDashPathHits(active.start, active.end, enemies).map((enemy) => enemy.id),
    ["front", "middle", "cursor-row"],
  );
});

test("Dash uses a forgiving arcade-width corridor without hitting distant rows", () => {
  const start = { x: 100, y: 200 },
    end = { x: 600, y: 200 },
    intuitiveNearMiss = { x: 350, y: 242, w: 34, h: 30, hp: 3 },
    distantRow = { x: 350, y: 255, w: 34, h: 30, hp: 3 };
  assert.equal(DASH_PATH_PADDING, 28);
  assert.equal(dashPathHitsEntity(start, end, intuitiveNearMiss), true);
  assert.equal(dashPathHitsEntity(start, end, distantRow), false);
});

test("Dash acquisition pulses the cursor and cursor movement works without an enemy", () => {
  const player = { x: 100, y: 200 };
  const state = createDashState(1);
  grantDashInPlace(state);
  assert.equal(state.attentionRemaining, DASH_AIM_ATTENTION);
  advanceDashInPlace(state, player, 0.4);
  assert.equal(state.attentionRemaining, DASH_AIM_ATTENTION - 0.4);
  const active = beginDashInPlace(state, player, { x: 180, y: 250 }, {
    left: 20, right: 1118, top: 68, bottom: 472,
  });
  assert.deepEqual(active.end, { x: 180, y: 250 });
  assert.equal(state.charge, 0);
  assert.equal(state.uses, 1);
  assert.equal(state.attentionRemaining, 0);
});

test("Dash pickup grants one non-stacking charge with at most two grants per level", () => {
  const state = createDashState(1);
  assert.deepEqual(state, {
    level: 1,
    charge: 0,
    grants: 0,
    uses: 0,
    drops: 0,
    active: null,
    safetyRemaining: 0,
    attentionRemaining: 0,
    lastDirection: { x: 1, y: 0 },
  });
  assert.equal(DASH_MAX_GRANTS, 2);
  assert.equal(grantDashInPlace(state), true);
  assert.equal(state.charge, 1);
  assert.equal(state.grants, 1);
  assert.equal(grantDashInPlace(state), false, "charges never stack");

  const first = beginDashInPlace(state, { x: 100, y: 200 }, { x: 500, y: 200 }, {
    left: 20, right: 1118, top: 68, bottom: 472,
  });
  assert.ok(first);
  assert.equal(state.charge, 0);
  assert.equal(state.uses, 1);
  state.active = null;
  state.safetyRemaining = 0;

  assert.equal(grantDashInPlace(state), true);
  assert.equal(state.grants, 2);
  state.charge = 0;
  assert.equal(grantDashInPlace(state), false, "third level grant is blocked");
});

test("Dash level reset clears charge and budgets while preserving forward fallback", () => {
  const state = createDashState(3);
  state.charge = 1;
  state.grants = 2;
  state.uses = 1;
  state.lastDirection = { x: 0, y: -1 };
  assert.equal(resetDashForLevelInPlace(state, 4), state);
  assert.deepEqual(state, {
    level: 4,
    charge: 0,
    grants: 0,
    uses: 0,
    drops: 0,
    active: null,
    safetyRemaining: 0,
    attentionRemaining: 0,
    lastDirection: { x: 1, y: 0 },
  });
});

test("exactly two Dash pickups are scheduled at deterministic kill milestones per level", () => {
  assert.deepEqual(DASH_DROP_KILLS, [7, 20]);
  const state = createDashState(1);
  for (let kills = 0; kills < 7; kills++) assert.equal(shouldDropDashPickupInPlace(state, kills), false);
  assert.equal(shouldDropDashPickupInPlace(state, 7), true);
  assert.equal(state.drops, 1);
  assert.equal(shouldDropDashPickupInPlace(state, 7), false, "same milestone cannot duplicate");
  assert.equal(shouldDropDashPickupInPlace(state, 19), false);
  assert.equal(shouldDropDashPickupInPlace(state, 20), true);
  assert.equal(state.drops, 2);
  assert.equal(shouldDropDashPickupInPlace(state, 200), false);
});

test("aim direction normalizes toward the crosshair and retains the last valid direction", () => {
  assert.deepEqual(dashDirection({ x: 100, y: 100 }, { x: 130, y: 140 }), { x: 0.6, y: 0.8 });
  assert.deepEqual(
    dashDirection({ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 0, y: -1 }),
    { x: 0, y: -1 },
  );
  assert.deepEqual(dashDirection({ x: 0, y: 0 }, null, null), { x: 1, y: 0 });
});

test("begin and advance consume one charge, clamp the endpoint, and provide only brief safety", () => {
  assert.equal(DASH_DURATION, 0.18);
  const state = createDashState(1);
  grantDashInPlace(state);
  const active = beginDashInPlace(
    state,
    { x: 100, y: 100 },
    { x: -300, y: -300 },
    { left: 20, right: 1118, top: 68, bottom: 472 },
  );
  assert.deepEqual(active.start, { x: 100, y: 100 });
  assert.equal(active.end.x, 20);
  assert.equal(active.end.y, 68);
  assert.equal(dashIsSafe(state), true);

  const player = { x: 100, y: 100 };
  assert.equal(advanceDashInPlace(state, player, DASH_DURATION / 2), true);
  assert.ok(player.x < 100 && player.x > 20);
  assert.ok(player.y < 100 && player.y > 68);
  assert.equal(advanceDashInPlace(state, player, DASH_DURATION), false);
  assert.deepEqual({ x: player.x, y: player.y }, active.end);
  assert.equal(state.active, null);
  assert.equal(dashIsSafe(state), true, "short post-travel safety remains");
  advanceDashInPlace(state, player, 0.09);
  assert.equal(dashIsSafe(state), false);
});

test("swept Dash collision hits every eligible enemy crossing the path, not only the endpoint", () => {
  const start = { x: 100, y: 100 }, end = { x: 500, y: 300 };
  assert.equal(dashPathHitsEntity(start, end, { x: 250, y: 175, w: 34, h: 34 }), true);
  assert.equal(dashPathHitsEntity(start, end, { x: 250, y: 300, w: 34, h: 34 }), false);
  const enemies = [
    { id: "a", x: 175, y: 138, w: 34, h: 34, hp: 2 },
    { id: "b", x: 340, y: 220, w: 52, h: 38, hp: 7 },
    { id: "miss", x: 300, y: 390, w: 34, h: 34, hp: 2 },
    { id: "dead", x: 420, y: 260, w: 34, h: 34, hp: 0 },
    { id: "fixed", x: 450, y: 275, w: 34, h: 34, hp: 10, dashImmune: true },
  ];
  assert.deepEqual(collectDashPathHits(start, end, enemies).map((enemy) => enemy.id), ["a", "b"]);
});

test("boss Dash damage is meaningful but bounded and never an instant-delete helper", () => {
  assert.equal(dashBossDamage({ maxHp: 80, hp: 80 }), 8);
  assert.equal(dashBossDamage({ maxHp: 250, hp: 250 }), 20);
  assert.equal(dashBossDamage({ maxHp: 2000, hp: 2000 }), 25);
  assert.equal(dashBossDamage({ maxHp: 0, hp: 0 }), 0);
});
