import test from "node:test";
import assert from "node:assert/strict";
import * as logicModule from "../js/logic.js";
import {
  interpolateScalar,
  syncPreviousPosition,
  capturePreviousPositions,
  boostActivationBurst,
  resetBoostActivation,
} from "../js/logic.js";
import {
  W,
  WORLD_SPEED,
  PLAYER_TARGET_SPEED,
  ARCADE_TEMPO,
  RUN_SEED,
  mulberry32,
  hit,
  separateEnemyBodiesInPlace,
  advanceWingCohesionInPlace,
  resetEnemyBodyOffsetInPlace,
  UPGRADES,
  LEVEL_EVENTS,
  ENCOUNTER_PLACEMENTS,
  validWalkerPlacement,
  HERO_FRAME_ANCHORS,
  selectHeroFrame,
  heroFramePlacement,
  heroMuzzleOrigin,
  heroThrusterOrigin,
  projectileSpawn,
  inputAction,
  actionHeld,
  createBoostState,
  advanceBoostState,
  advanceBoostStateInPlace,
  boostSpeedFactor,
  desiredPropulsionVelocity,
  advanceTrailEmitterInPlace,
  emitMovementTrail,
  emitBoostPoof,
  advanceMovementTrailsInPlace,
  eventsBetween,
  bossPhase,
  applyDamage,
  applyUpgrade,
  nextUpgrade,
  createRunState,
  advanceRun,
  resolveDeath,
  resolveBoss,
  restartRun,
  phaseForTime,
  worldDistanceAt,
  advanceWorldDistance,
  backgroundSelection,
  backgroundPlatePlacement,
  renderBoundsVisible,
  approachVelocity,
  visibleLandmarks,
  landmarkPlacement,
  landmarkRenderPlacement,
  railVisibleSurface,
  visualBounds,
  clampPlayerToVisual,
  clampPickupReachY,
  advanceProgressPickupAttractionInPlace,
  leftwardOffset,
  wrappedOffset,
  motionOffsets,
  railActIds,
  hostileCanAttack,
  selectSeekerTarget,
  selectSeekerTargetFromLists,
  steerSeeker,
  bossPhaseTransition,
  ENEMY_RENDER_SIZES,
  GENERATED_COMBAT_BOUNDS,
  enemyBaseHp,
  enemyMoveFactor,
  generatedApproachSpeed,
  surfaceAttackLane,
  reenterGeneratedEnemyInPlace,
  GUN_HEAT_PER_SHOT,
  createGunHeatState,
  gunCanFire,
  registerGunShotInPlace,
  advanceGunHeatInPlace,
  enemyEmitterOrigin,
  advanceEnemyAttack,
  bossEmitterOrigin,
  advanceBossAttack,
  seekerTrailSample,
  seekerTrailHasRoom,
  projectileImpactCue,
  applyBossHit,
  startTerminal,
  advanceTerminal,
  terminalFinishAction,
  seekerOrientation,
  deathFeedbackProfile,
  listHasRoom,
  advanceParticle,
  advanceParticlesInPlace,
  compactInPlace,
  readBestScore,
  settleRunResult,
  upgradeKeyIndex,
  readyUpgradeCue,
  recordDamageCause,
  clearDamageCause,
  seekerWarningAllowed,
  CHAIN_WINDOW,
  chainMultiplier,
  createChainState,
  registerChainKill,
  advanceChain,
  advanceChainInPlace,
  resetChain,
  scoreAward,
  createArcadeScoreBurst,
  advanceArcadeScoreBurstsInPlace,
  enemyUsesRangedAttack,
  setBanner,
  advanceBanner,
  respawnReadyCue,
  enemyCenterReachRange,
  clampEnemyVisualY,
  landmarkPreviewDistance,
  createPixelDeathChunks,
  advancePixelDeathChunksInPlace,
  pixelDeathMosaic,
  advanceEnemyDamageInPlace,
  advancePairedAttackInPlace,
  advanceArcLancerInPlace,
  advancePhaseHaloInPlace,
  advanceCoilViperInPlace,
  advanceCoilPulseInPlace,
  advanceForkHunterInPlace,
  forkHunterSlug,
  advanceOrbitRazorInPlace,
  orbitRazorBlade,
  advanceOrbitBladeInPlace,
  advanceBulwarkGuardInPlace,
  advanceWardenAnchorInPlace,
  selectAnchorTarget,
  anchorProtectedDamage,
  bossHitScore,
  advanceNullSeedInPlace,
  nullSowerBurst,
  criticalWarningTransition,
  X1X_LEVEL_AVAILABLE,
  X1X_BONUS_THRESHOLD,
  X1X_SCORE_MULTIPLIER,
  X1X_COMBAT_AVAILABLE,
  X1X_AMBIENT_AVAILABLE,
  X1X_ACTIVE_CAP,
  x1xAmbientDropPlan,
  WAVE_READY_DURATION,
  createWaveReady,
  advanceWaveReadyInPlace,
  createX1xLevelChallenge,
  queueX1xEnemyDropInPlace,
  releaseX1xEnemyDropsInPlace,
  advanceX1xDropBudgetInPlace,
  collectX1xForLevelInPlace,
  loseX1xForLevelInPlace,
  settleX1xLevelBonus,
  collectWeaponProgressInPlace,
  weaponProgressDropForEnemyKill,
  powerupDropForEnemyKill,
  playerShotDamage,
  consumeBossHitInPlace,
  weaponDisplayName,
  pickupRenderHeight,
  missileControlPrompt,
  respawnFollowupPrompt,
} from "../js/logic.js";
test("phase halo telegraphs then warps to the mirrored lane and releases converging fire", () => {
  const halo = { y: 260, phaseHaloState: "glide", phaseHaloClock: 0, telegraph: 0 };
  let step = advancePhaseHaloInPlace(halo, 0.9, 360, 104, 404);
  assert.deepEqual(step, { mode: "glide", speed: -92, warped: false, release: false });
  step = advancePhaseHaloInPlace(halo, 0.25, 360, 104, 404);
  assert.equal(step.mode, "charge");
  assert.ok(halo.telegraph > 0);
  assert.equal(halo.phaseHaloTarget, 148);
  step = advancePhaseHaloInPlace(halo, 0.45, 360, 104, 404);
  assert.deepEqual(step, { mode: "recover", speed: -58, warped: true, release: true });
  assert.equal(halo.y, 148);
  assert.equal(halo.base, 148);
  assert.equal(advancePhaseHaloInPlace(halo, 0.8, 200, 104, 404).mode, "glide");
});

test("coil viper slithers broadly and releases a bounded oscillating pulse", () => {
  const viper = { age: 0.8, coilAttackClock: 0 };
  let step = advanceCoilViperInPlace(viper, 0.8);
  assert.equal(step.release, false);
  assert.ok(Math.abs(step.offset) <= 70);
  viper.age = 1.35;
  step = advanceCoilViperInPlace(viper, 0.55);
  assert.deepEqual(step, { speed: -108, offset: Math.sin(1.35 * 3.1) * 70, release: true });
  const pulse = { x: 700, y: 250, originY: 250, age: 0, vx: -180, waveAmp: 42, waveFreq: 7 };
  assert.equal(advanceCoilPulseInPlace(pulse, 0.25), pulse);
  assert.equal(pulse.x, 655);
  assert.equal(pulse.age, 0.25);
  assert.ok(Math.abs(pulse.y - pulse.originY) <= 42);
  assert.ok(Number.isFinite(pulse.y));
});

test("fork hunter tracks braces and releases one fast rail slug", () => {
  const hunter = { x: 700, y: 120, forkState: "track", forkClock: 0, telegraph: 0 };
  let step = advanceForkHunterInPlace(hunter, 0.9, 340);
  assert.deepEqual(step, { mode: "brace", speed: -38, release: false });
  assert.equal(hunter.y, 340);
  assert.ok(hunter.telegraph > 0);
  step = advanceForkHunterInPlace(hunter, 0.46, 100);
  assert.deepEqual(step, { mode: "recover", speed: -54, release: true });
  const slug = forkHunterSlug(hunter, 1.2);
  assert.equal(slug.kind, "rail-slug");
  assert.equal(slug.vy, 0);
  assert.ok(slug.vx <= -500);
  assert.ok(slug.r >= 8);
  assert.equal(advanceForkHunterInPlace(hunter, 0.75, 100).mode, "track");
});

test("orbit razor loops and emits one finite curved blade", () => {
  const razor = { x: 720, y: 250, age: 0.6, orbitAttackClock: 0 };
  let step = advanceOrbitRazorInPlace(razor, 0.8);
  assert.equal(step.release, false);
  assert.ok(Math.abs(step.offset) <= 56);
  razor.age = 1.7;
  step = advanceOrbitRazorInPlace(razor, 0.9);
  assert.equal(step.release, true);
  assert.ok(step.speed >= -151 && step.speed <= -41);
  const blade = orbitRazorBlade(razor, 1);
  const initialSpeed = Math.hypot(blade.vx, blade.vy);
  assert.equal(blade.kind, "orbit-blade");
  assert.equal(advanceOrbitBladeInPlace(blade, 0.25), true);
  assert.ok(Math.abs(Math.hypot(blade.vx, blade.vy) - initialSpeed) < 1e-9);
  assert.ok(blade.life < 1.4);
  assert.equal(advanceOrbitBladeInPlace(blade, 2), false);
});

test("canonical wave ready gate completes exactly once after a four-second pause", () => {
  assert.equal(WAVE_READY_DURATION, 4);
  const ready = createWaveReady(2);
  assert.deepEqual(ready, {
    level: 2,
    remaining: 4,
    duration: 4,
    complete: false,
  });
  assert.equal(advanceWaveReadyInPlace(ready, 1.2), false);
  assert.equal(ready.remaining, 2.8);
  assert.equal(advanceWaveReadyInPlace(ready, 2.8), true);
  assert.equal(ready.remaining, 0);
  assert.equal(ready.complete, true);
  assert.equal(advanceWaveReadyInPlace(ready, 1), false);
});

test("X1X challenge makes thirty a skill target with sparse authored free cores", () => {
  assert.equal(X1X_LEVEL_AVAILABLE, 34);
  assert.equal(X1X_COMBAT_AVAILABLE, 30);
  assert.equal(X1X_AMBIENT_AVAILABLE, 4);
  assert.equal(X1X_ACTIVE_CAP, 2);
  assert.equal(X1X_BONUS_THRESHOLD, 30);
  assert.equal(X1X_SCORE_MULTIPLIER, 10);
  const plans = Array.from({ length: 4 }, (_, index) => x1xAmbientDropPlan(2, index));
  assert.deepEqual(plans.map(({ progress }) => progress), [0.18, 0.4, 0.63, 0.84]);
  assert.ok(plans.every(({ y }) => y >= 150 && y <= 390));
  assert.equal(new Set(plans.map(({ y }) => y)).size, 4);
  assert.notDeepEqual(
    plans.map(({ y }) => y),
    Array.from({ length: 4 }, (_, index) => x1xAmbientDropPlan(3, index).y),
  );
  assert.equal(x1xAmbientDropPlan(2, 4), null);
  const challenge = createX1xLevelChallenge(1_000);
  assert.deepEqual(
    {
      available: challenge.available,
      combatAvailable: challenge.combatAvailable,
      ambientAvailable: challenge.ambientAvailable,
      threshold: challenge.threshold,
      spawned: challenge.spawned,
      combatQueued: challenge.combatQueued,
      combatSpawned: challenge.combatSpawned,
      ambientSpawned: challenge.ambientSpawned,
      collected: challenge.collected,
    },
    {
      available: 34,
      combatAvailable: 30,
      ambientAvailable: 4,
      threshold: 30,
      spawned: 0,
      combatQueued: 0,
      combatSpawned: 0,
      ambientSpawned: 0,
      collected: 0,
    },
  );
  assert.equal(advanceX1xDropBudgetInPlace(challenge, 0, 80, 40), 0);
  assert.equal(advanceX1xDropBudgetInPlace(challenge, 14.39, 80, 40), 0);
  assert.equal(advanceX1xDropBudgetInPlace(challenge, 14.4, 80, 40), 1);
  assert.equal(advanceX1xDropBudgetInPlace(challenge, 80, 80, 40), 3);
  for (let i = 0; i < 30; i++) assert.equal(queueX1xEnemyDropInPlace(challenge), true);
  assert.equal(queueX1xEnemyDropInPlace(challenge), false);
  for (let i = 0; i < 15; i++)
    assert.equal(releaseX1xEnemyDropsInPlace(challenge, X1X_ACTIVE_CAP), 2);
  assert.equal(challenge.spawned, 34);
  assert.equal(challenge.combatSpawned, 30);
  assert.equal(challenge.ambientSpawned, 4);
  for (let i = 0; i < 30; i++) collectX1xForLevelInPlace(challenge);
  const result = settleX1xLevelBonus(3_000, challenge);
  assert.deepEqual(result, {
    score: 21_000,
    levelScore: 2_000,
    bonus: 18_000,
    earned: true,
    collected: 30,
    available: 34,
    threshold: 30,
    multiplier: 10,
  });
  assert.equal(settleX1xLevelBonus(99_999, challenge), result);
});
test("X1X challenge has no partial bonus and tracks misses without overcounting", () => {
  const challenge = createX1xLevelChallenge(500);
  advanceX1xDropBudgetInPlace(challenge, 40, 80, 6);
  assert.equal(challenge.spawned, 2);
  collectX1xForLevelInPlace(challenge);
  assert.equal(challenge.collected, 1);
  for (let i = 0; i < 9; i++) loseX1xForLevelInPlace(challenge);
  assert.equal(challenge.lost, 1);
  const result = settleX1xLevelBonus(1_500, challenge);
  assert.equal(result.earned, false);
  assert.equal(result.bonus, 0);
  assert.equal(result.score, 1_500);
});
test("seeded effects are deterministic", () => {
  const a = mulberry32(42),
    b = mulberry32(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
test("forgiving collision honors inset", () => {
  assert.equal(
    hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 8, y: 0, w: 10, h: 10 }, 2),
    false,
  );
  assert.equal(
    hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 4, y: 0, w: 10, h: 10 }, 2),
    true,
  );
});
test("solid enemies separate deterministically while anchored defenses remain fixed", () => {
  const enemies = [
    { type: "turret", surface: "floor", x: 300, y: 430, base: 430, w: 96, h: 64, hp: 5, px: 299, py: 429 },
    { type: "rift-manta", x: 310, y: 430, base: 430, w: 96, h: 64, hp: 5, px: 309, py: 429 },
    { type: "arc-lancer", x: 312, y: 430, base: 430, w: 96, h: 48, hp: 5, px: 311, py: 429 },
  ];
  const before = structuredClone(enemies);
  const resolved = separateEnemyBodiesInPlace(enemies, { top: 68, bottom: 472, maxPush: 8 });
  assert.ok(resolved >= 2);
  assert.deepEqual(
    { x: enemies[0].x, y: enemies[0].y, base: enemies[0].base },
    { x: 300, y: 430, base: 430 },
  );
  assert.notDeepEqual(
    enemies.slice(1).map(({ x, y }) => [x, y]),
    before.slice(1).map(({ x, y }) => [x, y]),
  );
  assert.deepEqual(enemies.map(({ base, px, py }) => [base, px, py]), before.map(({ base, px, py }) => [base, px, py]));
  assert.ok(enemies.slice(1).every((enemy) => Math.hypot(enemy.bodyOffsetX || 0, enemy.bodyOffsetY || 0) <= 12));
  for (const enemy of enemies)
    assert.ok(enemy.y >= 68 + enemy.h / 2 && enemy.y <= 472 - enemy.h / 2);
  const replay = structuredClone(before);
  separateEnemyBodiesInPlace(replay, { top: 68, bottom: 472, maxPush: 8 });
  assert.deepEqual(replay, enemies);
  for (const enemy of enemies) resetEnemyBodyOffsetInPlace(enemy);
  assert.deepEqual(enemies.map(({ x, y, base }) => [x, y, base]), before.map(({ x, y, base }) => [x, y, base]));
});
test("wing cohesion preserves authored slots and survives leader loss", () => {
  const enemies = [
    { wingId: "2:1:0", wingSlot: 0, wingOffsetX: 0, wingOffsetY: 0, x: 620, y: 210, w: 72, h: 36 },
    { wingId: "2:1:0", wingSlot: 1, wingOffsetX: 90, wingOffsetY: -70, x: 890, y: 360, w: 72, h: 36 },
    { wingId: "2:1:0", wingSlot: 2, wingOffsetX: 150, wingOffsetY: 75, x: 430, y: 90, w: 72, h: 36 },
  ];
  const error = (anchor, enemy) =>
    Math.hypot(
      anchor.x + enemy.wingOffsetX - anchor.wingOffsetX - enemy.x,
      anchor.y + enemy.wingOffsetY - anchor.wingOffsetY - enemy.y,
    );
  const before = enemies.slice(1).map((enemy) => error(enemies[0], enemy));
  for (let frame = 0; frame < 120; frame++)
    advanceWingCohesionInPlace(enemies, 1 / 60, { top: 104, bottom: 404 });
  const after = enemies.slice(1).map((enemy) => error(enemies[0], enemy));
  assert.ok(after.every((value, index) => value < before[index] * 0.08));
  assert.ok(enemies.every((enemy) => enemy.y >= 104 + enemy.h / 2 && enemy.y <= 404 - enemy.h / 2));
  enemies.shift();
  const fallbackBefore = error(enemies[0], enemies[1]);
  for (let frame = 0; frame < 30; frame++)
    advanceWingCohesionInPlace(enemies, 1 / 60, { top: 104, bottom: 404 });
  assert.ok(error(enemies[0], enemies[1]) <= fallbackBefore);
});

test("committed dash and X1X objective movement ghost through body separation", () => {
  const enemies = [
    { type: "arc-lancer", lancerPhase: "dash", x: 300, y: 270, base: 270, w: 96, h: 48, hp: 5 },
    { type: "x1x-leech", carryingCore: true, x: 300, y: 270, base: 270, w: 80, h: 40, hp: 3 },
    { type: "rift-manta", x: 300, y: 270, base: 270, w: 96, h: 64, hp: 5 },
  ];
  const before = structuredClone(enemies);
  assert.equal(separateEnemyBodiesInPlace(enemies), 0);
  assert.deepEqual(enemies, before);
});
test("twelve-enemy body separation stays finite bounded and drift-free for ten thousand steps", () => {
  const enemies = Array.from({ length: 12 }, (_, index) => ({
    type: index === 0 ? "turret" : index % 3 === 0 ? "rift-manta" : "weaver",
    surface: index === 0 ? "floor" : "air",
    x: 300 + (index % 4) * 18,
    y: 210 + Math.floor(index / 4) * 18,
    base: 210 + Math.floor(index / 4) * 18,
    w: 84,
    h: 48,
    hp: 5,
    px: 0,
    py: 0,
  }));
  const bases = enemies.map((enemy) => enemy.base);
  for (let step = 0; step < 10_000; step++) {
    for (const [index, enemy] of enemies.entries()) {
      resetEnemyBodyOffsetInPlace(enemy);
      enemy.x = 300 + (index % 4) * 18;
      enemy.y = enemy.base;
    }
    separateEnemyBodiesInPlace(enemies, { top: 68, bottom: 472, maxPush: 3 });
    for (const enemy of enemies) {
      assert.ok([enemy.x, enemy.y, enemy.bodyOffsetX || 0, enemy.bodyOffsetY || 0].every(Number.isFinite));
      assert.ok(Math.hypot(enemy.bodyOffsetX || 0, enemy.bodyOffsetY || 0) <= 12);
    }
  }
  assert.deepEqual(enemies.map((enemy) => enemy.base), bases);
});
test("short authored timeline reaches boss at 95 seconds", () => {
  assert.ok(LEVEL_EVENTS.length >= 18);
  assert.deepEqual(
    [...LEVEL_EVENTS].sort((a, b) => a.time - b.time),
    LEVEL_EVENTS,
  );
  assert.deepEqual(
    eventsBetween(93, 96).map((e) => e.id),
    ["bossWarning", "boss"],
  );
  assert.equal(LEVEL_EVENTS.at(-1).time, 95);
});
test("world distance increases deterministically and run tracks it", () => {
  assert.equal(worldDistanceAt(10), 1280);
  assert.equal(advanceWorldDistance(100, 0.5), 164);
  const s = createRunState();
  advanceRun(s, 100);
  assert.equal(s.worldDistance, 12800);
  assert.equal(s.eventIndex, LEVEL_EVENTS.length);
});
test("arcade tempo makes active combat materially faster without changing fixed-step simulation", () => {
  assert.equal(ARCADE_TEMPO, 1.22);
});
test("round seven speeds are modest bounded increases, never runaway", () => {
  assert.ok(WORLD_SPEED >= 126 && WORLD_SPEED <= 130);
  assert.ok(PLAYER_TARGET_SPEED >= 330 && PLAYER_TARGET_SPEED <= 340);
  assert.equal(LEVEL_EVENTS.at(-1).time, 95);
});
test("exponential player approach is frame-rate stable and normalized", () => {
  const one = approachVelocity(0, PLAYER_TARGET_SPEED, 1 / 30, 22),
    two = approachVelocity(
      approachVelocity(0, PLAYER_TARGET_SPEED, 1 / 60, 22),
      PLAYER_TARGET_SPEED,
      1 / 60,
      22,
    );
  assert.ok(Math.abs(one - two) < 1e-9);
  assert.ok(one > 0 && one < PLAYER_TARGET_SPEED);
  assert.equal(approachVelocity(44, 44, 1 / 60, 22), 44);
});
test("background act selection crossfades at authored boundaries", () => {
  assert.deepEqual([0, 32, 33, 68, 95].map(phaseForTime), [0, 0, 1, 2, 2]);
  assert.deepEqual(backgroundSelection(33), { act: 1, previous: 0, mix: 0 });
  assert.deepEqual(backgroundSelection(37), { act: 1, previous: 0, mix: 1 });
  assert.deepEqual(backgroundSelection(69), {
    act: 2,
    previous: 1,
    mix: 0.25,
  });
});
test("renderer visibility bounds keep edge actors and reject fully staged offscreen actors", () => {
  assert.equal(renderBoundsVisible(1138, 270, 80, 40), true, "an actor touching the right edge stays drawable");
  assert.equal(renderBoundsVisible(1208, 270, 80, 40, 24), false, "a fully staged right-edge actor is culled");
  assert.equal(renderBoundsVisible(-68, 270, 80, 40, 24), false, "a fully exited actor is culled");
  assert.equal(renderBoundsVisible(400, 270, 80, 40), true);
  assert.equal(renderBoundsVisible(Number.NaN, 270, 80, 40), false);
});
test("full scene plates cover-crop once and pan left monotonically to a clamped edge", () => {
  for (let act = 0; act < 3; act++) {
    const start = [0, 33, 68][act],
      end = [33, 68, 95][act],
      samples = [start, start + 10, start + 30, end].map((t) =>
        backgroundPlatePlacement(act, t),
      );
    for (const q of samples) {
      assert.equal(q.width, W + 192);
      assert.ok(Math.abs(q.width / q.height - 1152 / 540) < 1e-9);
      assert.ok(q.height >= 540);
      assert.ok(q.x <= 0);
      assert.ok(q.x + q.width >= W);
      assert.ok(q.y <= 0 && q.y + q.height >= 540);
    }
    for (let i = 1; i < samples.length; i++)
      assert.ok(samples[i].x <= samples[i - 1].x, "plate reversed");
    assert.equal(samples.at(-1).x, W - samples.at(-1).width);
  }
});
test("motion offsets are deterministic, monotonically leftward, and comfort ordered", () => {
  for (const reduced of [false, true]) {
    const frames = [0, 10, 20, 40].map((t) =>
      motionOffsets(worldDistanceAt(t), reduced),
    );
    for (const layer of ["far", "landmark", "rail"])
      for (let i = 1; i < frames.length; i++)
        assert.ok(frames[i][layer] < frames[i - 1][layer], `${layer} reversed`);
    for (const f of frames.slice(1))
      assert.ok(
        Math.abs(f.far) < Math.abs(f.landmark) &&
          Math.abs(f.landmark) <= Math.abs(f.rail),
      );
  }
  assert.equal(leftwardOffset(100, 0.5), -50);
  assert.deepEqual(
    [0, 1, 2, 9].map((d) => wrappedOffset(d, 7)),
    [0, -1, -2, -2],
  );
});
test("rail selection follows acts and preserves registered four-second mix", () => {
  assert.deepEqual(railActIds(0), {
    current: "containment",
    previous: "containment",
    mix: 1,
  });
  assert.deepEqual(railActIds(35), {
    current: "foundry",
    previous: "containment",
    mix: 0.5,
  });
  assert.deepEqual(railActIds(70), {
    current: "breach",
    previous: "foundry",
    mix: 0.5,
  });
});
test("landmarks preserve authored order and despawn after passing", () => {
  const early = visibleLandmarks(0).map((x) => x.id),
    near = visibleLandmarks(800).map((x) => x.id),
    gone = visibleLandmarks(2700).map((x) => x.id);
  assert.deepEqual(early, []);
  assert.deepEqual(near, ["tank-bank"]);
  assert.ok(!gone.includes("tank-bank"));
  for (const d of [0, 2500, 6800, 13200]) {
    const ls = visibleLandmarks(d);
    assert.deepEqual(
      ls.map((x) => x.index),
      [...ls].map((x) => x.index).sort((a, b) => a - b),
    );
  }
});
test("designated landmarks derive visible-alpha contact from explicit embedded mount metadata", () => {
  for (const act of ["containment", "foundry", "breach"]) {
    const edge = act === "foundry" ? "ceiling" : "floor";
    assert.ok(Number.isFinite(railVisibleSurface(act, edge)));
  }
  for (const id of [
    "tank-bank",
    "broken-pod",
    "blast-door",
    "server-stack",
    "security-gate",
    "rupture-fragments",
    "broken-rings",
    "fold-exit",
    "robot-arm",
  ]) {
    const m = landmarkPlacement(id),
      q = landmarkRenderPlacement(id),
      surface = railVisibleSurface(m.act, m.edge),
      target = surface + (m.edge === "floor" ? m.overlap : -m.overlap);
    assert.ok(m.alpha && m.source && m.drawWidth, id);
    assert.ok(m.overlap >= 12, `${id} needs structural rail overlap`);
    assert.ok(
      Math.abs(q.contact - target) <= 0.75,
      `${id} contact ${q.contact} missed embedded target ${target}`,
    );
  }
  assert.equal(landmarkPlacement("robot-arm").edge, "ceiling");
});
test("player-facing weapon names are plain SPREAD MISSILES and LASER", () => {
  assert.equal(weaponDisplayName("spread"), "SPREAD");
  assert.equal(weaponDisplayName("trident"), "SPREAD");
  assert.equal(weaponDisplayName("missile"), "MISSILES");
  assert.equal(weaponDisplayName("seeker"), "MISSILES");
  assert.equal(weaponDisplayName("laser"), "LASER");
  assert.equal(weaponDisplayName("lance"), "LASER");
});

test("weapon pickups stay compact at gameplay scale despite different aspect ratios", () => {
  assert.equal(pickupRenderHeight("trident"), 54);
  assert.equal(pickupRenderHeight("seeker"), 52);
  assert.equal(pickupRenderHeight("lance"), 34);
  assert.equal(pickupRenderHeight("shield-cell"), 62);
  assert.ok(54 * (360 / 216) < 100, "Spread must stay under 100px wide");
  assert.ok(52 * (360 / 203) < 100, "Missiles must stay under 100px wide");
  assert.ok(34 * (360 / 126) < 100, "Laser must stay under 100px wide");
});

test("all world bounds clamp pickups into every ship frame's collectible ceiling and floor reach", () => {
  const pickup = { w: 38, h: 38 },
    boundsList = [GENERATED_COMBAT_BOUNDS, { top: 68, bottom: 472 }, { top: 0, bottom: 540 }];
  for (const bounds of boundsList) {
    const worldBounds = { left: 0, right: W, ...bounds };
    for (let frame = 0; frame < HERO_FRAME_ANCHORS.length; frame++) {
      const placement = heroFramePlacement(frame);
      const ceilingPlayer = clampPlayerToVisual(130, -999, placement, worldBounds);
      const floorPlayer = clampPlayerToVisual(130, 999, placement, worldBounds);
      assert.equal(
        hit({ ...ceilingPlayer, w: 34, h: 18 }, { ...pickup, x: 130, y: clampPickupReachY(-999, bounds) }, -2),
        true,
        `ceiling ${bounds.top}-${bounds.bottom} frame ${frame}`,
      );
      assert.equal(
        hit({ ...floorPlayer, w: 34, h: 18 }, { ...pickup, x: 130, y: clampPickupReachY(999, bounds) }, -2),
        true,
        `floor ${bounds.top}-${bounds.bottom} frame ${frame}`,
      );
    }
  }
});

test("weapon-progress signals and caches attract after a readable grace period without affecting reward pickups", () => {
  const player = { x: 130, y: 270 };
  for (const type of ["signal", "cache"]) {
    const pickup = { type, x: 600, y: 60, age: 0.64 };
    assert.equal(advanceProgressPickupAttractionInPlace(pickup, player, 1 / 60), pickup);
    assert.deepEqual(pickup, { type, x: 600, y: 60, age: 0.64 });
    pickup.age = 0.66;
    advanceProgressPickupAttractionInPlace(pickup, player, 0.5);
    assert.equal(pickup.x, 540);
    assert.equal(pickup.y, 150);
  }
  for (const type of ["core", "dash", "repair", "shield-cell", "overdrive", "trident"]) {
    const pickup = { type, x: 600, y: 60, age: 4 };
    advanceProgressPickupAttractionInPlace(pickup, player, 1);
    assert.deepEqual(pickup, { type, x: 600, y: 60, age: 4 });
  }
});

test("missile ammo pickups grant 20 up to a 40-missile carry cap", () => {
  assert.equal(typeof logicModule.grantMissileAmmoInPlace, "function");
  assert.equal(typeof logicModule.consumeMissileAmmoInPlace, "function");
  const player = { missileAmmo: 0 };
  assert.equal(logicModule.grantMissileAmmoInPlace(player), 20);
  assert.equal(player.missileAmmo, 20);
  assert.equal(logicModule.grantMissileAmmoInPlace(player), 20);
  assert.equal(player.missileAmmo, 40);
  assert.equal(logicModule.grantMissileAmmoInPlace(player), 0);
  assert.equal(logicModule.consumeMissileAmmoInPlace(player, 2), 2);
  assert.equal(player.missileAmmo, 38);
  player.missileAmmo = 1;
  assert.equal(logicModule.consumeMissileAmmoInPlace(player, 2), 1);
  assert.equal(player.missileAmmo, 0);
});

test("missile ammo drops once mid-level and offers one low-ammo rescue late", () => {
  assert.equal(typeof logicModule.missileAmmoDropForLevelKill, "function");
  const player = { upgrades: ["spread", "missile"], missileAmmo: 18 };
  assert.equal(logicModule.missileAmmoDropForLevelKill(23, player, 0), null);
  assert.deepEqual(logicModule.missileAmmoDropForLevelKill(24, player, 0), {
    type: "missile-ammo",
    amount: 20,
    label: "MISSILES +20",
  });
  assert.equal(logicModule.missileAmmoDropForLevelKill(54, player, 1), null);
  player.missileAmmo = 5;
  assert.deepEqual(logicModule.missileAmmoDropForLevelKill(54, player, 1), {
    type: "missile-ammo",
    amount: 20,
    label: "MISSILES +20",
  });
  assert.equal(logicModule.missileAmmoDropForLevelKill(70, player, 2), null);
  assert.equal(
    logicModule.missileAmmoDropForLevelKill(24, { upgrades: ["spread"], missileAmmo: 0 }, 0),
    null,
  );
});

test("MISSILES control prompt persists until the first successful launch", () => {
  assert.equal(missileControlPrompt({ upgrades: ["spread"], missileTutorialDone: false }), null);
  assert.equal(
    missileControlPrompt({ upgrades: ["spread", "missile"], missileTutorialDone: false }),
    "MISSILES READY · PRESS X TO FIRE",
  );
  assert.equal(
    missileControlPrompt({ upgrades: ["spread", "missile"], missileTutorialDone: true }),
    null,
  );
});

test("respawn follow-up waits for READY to finish then restores unfinished missile teaching once", () => {
  const player = { upgrades: ["spread", "missile"], missileTutorialDone: false };
  assert.deepEqual(respawnFollowupPrompt(player, true, 2, 1), { text: null, pending: true });
  assert.deepEqual(respawnFollowupPrompt(player, true, 0.02, 0), {
    text: "MISSILES READY · PRESS X TO FIRE",
    pending: false,
  });
  assert.deepEqual(respawnFollowupPrompt(player, false, 0.02, 0), { text: null, pending: false });
  player.missileTutorialDone = true;
  assert.deepEqual(respawnFollowupPrompt(player, true, 0.02, 0), { text: null, pending: false });
});

test("enemy combat guarantees labeled weapon progress and a bounded shield budget", () => {
  const player = { shards: 0, upgrades: [] };
  assert.equal(weaponProgressDropForEnemyKill(1, "dart", player), null);
  assert.deepEqual(weaponProgressDropForEnemyKill(3, "dart", player), {
    type: "signal",
    amount: 1,
    weapon: "SPREAD",
    progress: "0/4",
  });
  assert.deepEqual(weaponProgressDropForEnemyKill(4, "elite", player), {
    type: "cache",
    amount: 2,
    weapon: "SPREAD",
    progress: "0/4",
  });
  assert.equal(powerupDropForEnemyKill(9), null);
  assert.equal(powerupDropForEnemyKill(10), "shield-cell");
  assert.equal(powerupDropForEnemyKill(20), "overdrive");
  assert.equal(powerupDropForEnemyKill(30), null);
  assert.equal(powerupDropForEnemyKill(40), "overdrive");
  assert.equal(powerupDropForEnemyKill(50), "shield-cell");

  for (let firstKill = 1; firstKill <= 760; firstKill++) {
    const drops = Array.from({ length: 76 }, (_, index) => powerupDropForEnemyKill(firstKill + index));
    assert.ok(
      drops.filter((drop) => drop === "shield-cell").length <= 2,
      `too many shields in kills ${firstKill}-${firstKill + 75}`,
    );
  }
  const openingDrops = Array.from({ length: 76 }, (_, index) => powerupDropForEnemyKill(index + 1));
  assert.equal(openingDrops.filter((drop) => drop === "shield-cell").length, 2);
  assert.equal(openingDrops.filter((drop) => drop === "overdrive").length, 3);
});

test("ordinary combat preserves an opening pulse phase before Trident and Seeker", () => {
  const player = { shards: 0, hp: 3, maxHp: 5, upgrades: [] };
  for (let kill = 1; kill <= 11; kill++) {
    const drop = weaponProgressDropForEnemyKill(kill, "dart", player);
    if (drop) collectWeaponProgressInPlace(player, drop.amount);
  }
  assert.deepEqual(player.upgrades, []);
  collectWeaponProgressInPlace(player, weaponProgressDropForEnemyKill(12, "dart", player).amount);
  assert.deepEqual(player.upgrades, ["spread"]);
  for (let kill = 13; kill <= 32; kill++) {
    const drop = weaponProgressDropForEnemyKill(kill, "dart", player);
    if (drop) collectWeaponProgressInPlace(player, drop.amount);
  }
  assert.deepEqual(player.upgrades, ["spread"]);
  collectWeaponProgressInPlace(player, weaponProgressDropForEnemyKill(33, "dart", player).amount);
  assert.deepEqual(player.upgrades, ["spread", "missile"]);
});

test("laser progress and direct pickups remain locked until Level 5", () => {
  const player = { shards: 0, hp: 3, maxHp: 5, upgrades: ["spread", "missile"] };
  assert.equal(weaponProgressDropForEnemyKill(36, "dart", player, 4), null);
  assert.equal(weaponProgressDropForEnemyKill(37, "elite", player, 4), null);
  assert.deepEqual(logicModule.collectWeaponProgressInPlace(player, 10, 4), {
    added: 10,
    installed: [],
    next: null,
  });
  assert.deepEqual(player.upgrades, ["spread", "missile"]);
  player.shards = 0;
  assert.deepEqual(weaponProgressDropForEnemyKill(36, "dart", player, 5), {
    type: "signal",
    amount: 1,
    weapon: "LASER",
    progress: "0/10",
  });
  assert.deepEqual(logicModule.applyWeaponPickup(player, "lance", 6, 4), {
    applied: false,
    installed: false,
    boosted: false,
    upgrade: "laser",
  });
  assert.deepEqual(player.upgrades, ["spread", "missile"]);
  assert.deepEqual(logicModule.applyWeaponPickup(player, "lance", 6, 5), {
    applied: true,
    installed: true,
    boosted: false,
    upgrade: "laser",
  });
});

test("Trident side bolts add coverage without tripling pulse damage", () => {
  assert.equal(playerShotDamage(0, false, false, false), 1);
  assert.equal(playerShotDamage(0.13, false, false, false), 0.35);
  assert.equal(playerShotDamage(-0.13, false, false, false), 0.35);
  assert.ok(Math.abs(
    playerShotDamage(-0.13, false, false, false) +
      playerShotDamage(0, false, false, false) +
      playerShotDamage(0.13, false, false, false) -
      1.7,
  ) < 1e-12);
  assert.equal(playerShotDamage(0.13, false, true, false), 0.6);
  assert.equal(playerShotDamage(0, true, false, false), 1.2);
});

test("laser travel is capped at 620 world pixels without shortening pulse shots", () => {
  assert.equal(typeof logicModule.advancePlayerProjectileInPlace, "function");
  const laser = { x: 100, y: 200, vx: 720, vy: 0, damage: 1.2, kind: "laser" };
  assert.equal(logicModule.advancePlayerProjectileInPlace(laser, 0.5), true);
  assert.deepEqual({ x: laser.x, travel: laser.travel, damage: laser.damage }, {
    x: 460,
    travel: 360,
    damage: 1.2,
  });
  assert.equal(logicModule.advancePlayerProjectileInPlace(laser, 0.5), false);
  assert.deepEqual({ x: laser.x, travel: laser.travel, damage: laser.damage, rangeExpired: laser.rangeExpired }, {
    x: 720,
    travel: 620,
    damage: 0,
    rangeExpired: true,
  });
  const pulse = { x: 100, y: 200, vx: 720, vy: 0, damage: 1, kind: "pulse" };
  assert.equal(logicModule.advancePlayerProjectileInPlace(pulse, 1), true);
  assert.equal(pulse.x, 820);
  assert.equal(pulse.damage, 1);
});

test("a piercing laser can damage a boss only once per projectile", () => {
  const laser = { kind: "laser", damage: 1.6, pierce: 2 };
  assert.equal(consumeBossHitInPlace(laser), 1.6);
  assert.deepEqual(laser, { kind: "laser", damage: 0, pierce: 0, bossHit: true });
  assert.equal(consumeBossHitInPlace(laser), 0);
});

test("weapon progress automatically installs cumulative weapons at exact costs", () => {
  const player = { shards: 0, hp: 3, maxHp: 5, upgrades: [] };
  let result = collectWeaponProgressInPlace(player, 2);
  assert.deepEqual(result, {
    added: 2,
    installed: [],
    next: { id: "spread", name: "SPREAD", progress: 2, cost: 4 },
  });
  result = collectWeaponProgressInPlace(player, 2);
  assert.deepEqual(result.installed, ["spread"]);
  assert.deepEqual(result.next, { id: "missile", name: "MISSILES", progress: 0, cost: 7 });
  assert.deepEqual(player.upgrades, ["spread"]);
  result = collectWeaponProgressInPlace(player, 8);
  assert.deepEqual(result.installed, ["missile"]);
  assert.equal(player.shards, 1);
  assert.deepEqual(player.upgrades, ["spread", "missile"]);
});

test("three stacking upgrades spend currency and cannot duplicate", () => {
  const p = { shards: 30, hp: 2, maxHp: 5, upgrades: [] };
  for (const u of UPGRADES) assert.equal(applyUpgrade(p, u.id), true);
  assert.deepEqual(p.upgrades, ["spread", "missile", "laser"]);
  assert.equal(nextUpgrade(p), null);
  assert.equal(applyUpgrade(p, "spread"), false);
});
test("damage respects invulnerability and bottoms at zero", () => {
  const p = { hp: 2, inv: 0, alive: true };
  assert.equal(applyDamage(p), true);
  assert.equal(applyDamage(p), false);
  p.inv = 0;
  applyDamage(p, 5);
  assert.equal(p.hp, 0);
});
test("boss phases have stable boundaries", () => {
  assert.equal(bossPhase(420), 1);
  assert.equal(bossPhase(285), 2);
  assert.equal(bossPhase(142), 3);
});
test("victory, game over, and restart form a complete loop", () => {
  const s = createRunState();
  s.boss = { hp: 0 };
  assert.equal(resolveBoss(s), "victory");
  const d = createRunState();
  d.lives = 2;
  assert.equal(resolveDeath(d), "life-lost");
  assert.equal(d.lives, 1);
  const final = createRunState();
  final.lives = 1;
  assert.equal(resolveDeath(final), "gameover");
  assert.deepEqual(restartRun(), createRunState());
});
test("walkers are upright and grounded", () => {
  const placements = Object.values(ENCOUNTER_PLACEMENTS).flat();
  assert.ok(placements.every(validWalkerPlacement));
  assert.ok(
    placements
      .filter((e) => e.type === "turret")
      .every((e) => e.surface === "floor" && e.y >= 420),
  );
});
test("firing state never changes hero frame or cockpit placement", () => {
  const neutral = selectHeroFrame({ time: 0.21 }),
    firing = selectHeroFrame({ time: 0.21, recoil: 1 });
  assert.equal(neutral, firing);
  const points = HERO_FRAME_ANCHORS.map((a, i) => {
    const q = heroFramePlacement(i);
    return {
      x: q.dx + (a.x * q.width) / 537,
      y: q.dy + (a.y * q.width) / 537,
      w: q.width,
      h: q.height,
    };
  });
  for (const p of points) {
    assert.ok(Math.abs(p.x - 40) < 1e-9);
    assert.ok(Math.abs(p.y) < 1e-9);
    assert.equal(p.w, 190);
  }
});
test("pulse spawn and muzzle flash share the visible frame-specific gun muzzle", () => {
  const player = { x: 130, y: 270 };
  for (let frame = 0; frame < 4; frame++) {
    const muzzle = heroMuzzleOrigin(frame, player);
    assert.deepEqual(projectileSpawn(player, frame, "pulse"), muzzle);
    assert.ok(
      muzzle.x > player.x + 55 && muzzle.x < player.x + 85,
      `frame ${frame} x`,
    );
    assert.ok(
      muzzle.y > player.y + 15 && muzzle.y < player.y + 35,
      `frame ${frame} y`,
    );
  }
  const missile = projectileSpawn(player, 0, "missile");
  assert.ok(missile.x > player.x && missile.y > player.y);
});
test("visual extents clamp independently from the small hitbox", () => {
  for (let frame = 0; frame < 3; frame++) {
    const q = heroFramePlacement(frame),
      left = clampPlayerToVisual(-50, 270, q),
      right = clampPlayerToVisual(1000, 270, q),
      top = clampPlayerToVisual(120, -90, q),
      bottom = clampPlayerToVisual(120, 620, q);
    for (const p of [left, right, top, bottom]) {
      const b = visualBounds(p.x, p.y, q);
      assert.ok(
        b.left >= -1e-9 &&
          b.right <= W + 1e-9 &&
          b.top >= -1e-9 &&
          b.bottom <= 540 + 1e-9,
      );
    }
  }
});
test("ranged enemies cannot attack until their full rendered body is readable inside the world", () => {
  assert.equal(hostileCanAttack({ x: W - 20, w: 44 }), false);
  assert.equal(hostileCanAttack({ x: W - 24, w: 44 }), true);
  assert.equal(hostileCanAttack({ x: -30, w: 44 }), false);
  assert.equal(hostileCanAttack({ x: W - 40, w: 44, readableW: 104 }), false);
  assert.equal(hostileCanAttack({ x: W - 52, w: 44, readableW: 104 }), true);
});
test("seekers deterministically choose a forward target and steer on a bounded arc", () => {
  const missile = { x: 300, y: 250, vx: 330, vy: 0 },
    behind = { x: 220, y: 220 },
    far = { x: 800, y: 400 },
    near = { x: 520, y: 100 };
  assert.equal(selectSeekerTarget(missile, [behind, far, near]), near);
  assert.equal(selectSeekerTarget(missile, [behind]), null);
  const a = steerSeeker(missile, near, 1 / 60),
    b = steerSeeker(missile, near, 1 / 60);
  assert.deepEqual(a, b);
  assert.ok(a.vx > 0 && a.vy < 0);
  assert.ok(Math.hypot(a.vx, a.vy) >= 329 && Math.hypot(a.vx, a.vy) <= 331);
  assert.ok(Math.abs(Math.atan2(a.vy, a.vx)) <= 2.8 / 60 + 0.0001);
});
test("boss phase changes cancel stale charges and guarantee a readable recovery beat", () => {
  assert.deepEqual(bossPhaseTransition(2, -0.1, 1, 0.3), {
    changed: true,
    shot: 0.8,
    charge: 0,
  });
  assert.deepEqual(bossPhaseTransition(2, 0.3, 1, 0.2), {
    changed: true,
    shot: 0.8,
    charge: 0,
  });
  assert.deepEqual(bossPhaseTransition(2, 1.1, 1, 0.1), {
    changed: true,
    shot: 1.1,
    charge: 0,
  });
  assert.deepEqual(bossPhaseTransition(2, 0, 2, 0.25), {
    changed: false,
    shot: 0,
    charge: 0.25,
  });
});
test("authored enemy emitters stay on the rendered body and release from its player-facing side", () => {
  const hitbox = { orb: 34, skimmer: 44, turret: 46, elite: 92 };
  for (const type of ["orb", "skimmer", "turret", "elite"])
    for (const frame of [0, 1]) {
      const e = { type, x: 600, y: 240, w: hitbox[type], age: frame / 4 },
        p = enemyEmitterOrigin(e),
        [w, h] = ENEMY_RENDER_SIZES[type];
      assert.ok(
        p.x >= e.x - w / 2 - 3 && p.x <= e.x - w / 2 + 18,
        `${type} frame ${frame} x`,
      );
      assert.ok(
        p.y >= e.y - h / 2 && p.y <= e.y + h / 2,
        `${type} frame ${frame} y`,
      );
      assert.ok(p.x < e.x - e.w / 2);
    }
});
test("jet families are faster and easier to destroy without weakening tanks", () => {
  assert.equal(enemyBaseHp("interceptor", 2), 1);
  assert.equal(enemyBaseHp("skimmer", 5), 3);
  assert.equal(enemyBaseHp("rammer", 7), 5);
  assert.equal(enemyBaseHp("rift-manta", 7), 5);
  assert.equal(enemyBaseHp("bulwark", 7), 7);
  assert.ok(enemyMoveFactor("interceptor") >= 1.2);
  assert.ok(enemyMoveFactor("skimmer") >= 1.12);
  assert.ok(enemyMoveFactor("rift-manta") >= 1.1);
  assert.equal(enemyMoveFactor("bulwark"), 1);
});
test("generated mobile roles advance with Wave 1 aggression while telegraphs and anchors hold", () => {
  assert.equal(generatedApproachSpeed("pressure", -76), -155);
  assert.equal(generatedApproachSpeed("flanker", -74), -145);
  assert.equal(generatedApproachSpeed("striker", -78), -150);
  assert.equal(generatedApproachSpeed("controller", -42), -105);
  assert.equal(generatedApproachSpeed("raider", -90), -150);
  assert.equal(generatedApproachSpeed("pressure", -205), -205);
  assert.equal(generatedApproachSpeed("anchor", -42), -42);
  assert.equal(generatedApproachSpeed("controller", -42, { telegraphing: true }), -42);
  assert.equal(generatedApproachSpeed("raider", 245, { retreating: true }), 245);
});
test("selected generated escorts re-enter once on a mirrored lane then retire normally", () => {
  const enemy = {
    x: -101,
    y: 154,
    base: 154,
    age: 8,
    shot: 0.1,
    entryOffset: 1.5,
    reentryPasses: 1,
    reentries: 0,
  };
  assert.equal(reenterGeneratedEnemyInPlace(enemy), true);
  assert.equal(enemy.reentryPasses, 0);
  assert.equal(enemy.reentries, 1);
  assert.equal(enemy.x, 1108);
  assert.equal(enemy.y, 354);
  assert.equal(enemy.base, 354);
  assert.equal(enemy.age, 0);
  assert.ok(enemy.shot >= 0.72);
  enemy.x = -101;
  assert.equal(reenterGeneratedEnemyInPlace(enemy), false);
  assert.equal(enemy.x, -101);
});
test("surface attackers launch from both structures into offset player attack lanes", () => {
  const bounds = GENERATED_COMBAT_BOUNDS;
  assert.equal(surfaceAttackLane("ceiling", 0, 270, bounds, 52), 138);
  assert.equal(surfaceAttackLane("floor", 0, 270, bounds, 52), 370);
  assert.equal(surfaceAttackLane("ceiling", 1.35, 270, bounds, 52), 212);
  assert.equal(surfaceAttackLane("floor", 1.35, 270, bounds, 52), 328);
  const ceilingMid = surfaceAttackLane("ceiling", 0.675, 270, bounds, 52),
    floorMid = surfaceAttackLane("floor", 0.675, 270, bounds, 52);
  assert.ok(ceilingMid > 138 && ceilingMid < 212);
  assert.ok(floorMid < 370 && floorMid > 328);
});
test("gun heat permits a fair burst then enforces a short hysteresis cooldown", () => {
  const gun = createGunHeatState(),
    shotsBeforeOverheat = Math.ceil(1 / GUN_HEAT_PER_SHOT);
  for (let shot = 1; shot < shotsBeforeOverheat; shot++) {
    assert.equal(gunCanFire(gun), true);
    assert.equal(registerGunShotInPlace(gun), true);
  }
  assert.equal(gun.overheated, false);
  assert.equal(registerGunShotInPlace(gun), true);
  assert.equal(gun.heat, 1);
  assert.equal(gun.overheated, true);
  assert.equal(gunCanFire(gun), false);
  assert.equal(registerGunShotInPlace(gun), false);
  advanceGunHeatInPlace(gun, 0.64, true);
  assert.equal(gun.overheated, true);
  advanceGunHeatInPlace(gun, 0.02, true);
  assert.equal(gun.overheated, false);
  assert.ok(gun.heat <= 0.28);
});
test("controlled tap firing cools between shots while held fire does not", () => {
  const gun = createGunHeatState();
  for (let shot = 0; shot < 8; shot++) registerGunShotInPlace(gun);
  const warm = gun.heat;
  advanceGunHeatInPlace(gun, 0.5, true);
  assert.equal(gun.heat, warm);
  advanceGunHeatInPlace(gun, 0.5, false);
  assert.ok(gun.heat < warm);
  assert.equal(gun.overheated, false);
});
test("later-level cooldown scaling increases attack frequency without shortening telegraphs", () => {
  const baseStart = advanceEnemyAttack({ shot: 0, charge: 0 }, "skim", 1 / 60, true, true, 1);
  const scaledStart = advanceEnemyAttack({ shot: 0, charge: 0 }, "skim", 1 / 60, true, true, 0.7);
  assert.equal(scaledStart.charge, baseStart.charge);
  const baseFire = advanceEnemyAttack(baseStart, "skim", baseStart.charge, true, true, 1);
  const scaledFire = advanceEnemyAttack(scaledStart, "skim", scaledStart.charge, true, true, 0.7);
  assert.ok(scaledFire.shot < baseFire.shot);
  assert.ok(Math.abs(scaledFire.shot - 1.19) < 1e-9);
});
test("generated dart fighters remain attack-capable", () => {
  assert.equal(enemyUsesRangedAttack("dart"), true);
  const start = advanceEnemyAttack({ shot: 0, charge: 0 }, "dart", 1 / 60, true, true);
  assert.equal(start.began, true);
  assert.ok(start.charge >= 0.25);
});
test("early fighters actively attack and skimmer jets recover quickly", () => {
  assert.equal(enemyUsesRangedAttack("sine"), true);
  let dart = advanceEnemyAttack({ shot: 0, charge: 0 }, "sine", 1 / 60, true, true);
  assert.equal(dart.began, true);
  assert.ok(dart.charge >= 0.25);
  dart = advanceEnemyAttack(dart, "sine", dart.charge, true, true);
  assert.equal(dart.release, true);
  assert.ok(dart.shot <= 2);
  let jet = advanceEnemyAttack({ shot: 0, charge: 0 }, "skim", 1 / 60, true, true);
  jet = advanceEnemyAttack(jet, "skim", jet.charge, true, true);
  assert.equal(jet.release, true);
  assert.ok(jet.shot <= 1.75);
});
test("aim skim and elite attacks charge once, release once, and cancel when unreadable", () => {
  for (const pattern of ["aim", "skim", "elite"]) {
    let s = advanceEnemyAttack(
      { shot: 0, charge: 0 },
      pattern,
      1 / 60,
      true,
      true,
    );
    assert.equal(s.began, true);
    assert.equal(s.release, false);
    assert.ok(s.charge >= 0.25 && s.charge <= 0.5);
    const held = advanceEnemyAttack(s, pattern, s.charge / 2, true, true);
    assert.equal(held.release, false);
    const fired = advanceEnemyAttack(held, pattern, held.charge, true, true);
    assert.equal(fired.release, true);
    assert.equal(fired.charge, 0);
    assert.ok(fired.shot >= 1);
    const next = advanceEnemyAttack(fired, pattern, 1 / 60, true, true);
    assert.equal(next.release, false);
    const cancelled = advanceEnemyAttack(
      { ...s, shot: -1 },
      pattern,
      1 / 60,
      false,
      true,
    );
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.charge, 0);
    assert.equal(cancelled.release, false);
    assert.equal(
      advanceEnemyAttack({ shot: -1, charge: 0 }, pattern, 1 / 60, false, true)
        .began,
      false,
    );
    assert.equal(
      advanceEnemyAttack(s, pattern, 1 / 60, true, false).release,
      false,
    );
  }
});
test("boss phase fan and radial attacks charge before one bounded release", () => {
  for (const [phase, count] of [
    [2, 7],
    [3, 14],
  ]) {
    let s = advanceBossAttack({ shot: 0, charge: 0 }, phase, 1 / 60, true);
    assert.equal(s.began, true);
    assert.equal(s.release, false);
    assert.ok(s.charge >= 0.3 && s.charge <= 0.5);
    s = advanceBossAttack(s, phase, s.charge, true);
    assert.equal(s.release, true);
    assert.equal(s.count, count);
    const held = advanceBossAttack(s, phase, 1 / 60, true);
    assert.equal(held.release, false);
    const cancelled = advanceBossAttack(
      { shot: -1, charge: 0.2 },
      phase,
      1 / 60,
      false,
    );
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.release, false);
  }
});
test("seeker trail sampling is deterministic, bounded, and continues smoothly without a target", () => {
  const missile = { x: 300, y: 250, vx: 330, vy: 0, trailClock: 0 };
  assert.deepEqual(seekerTrailSample(missile, 1 / 120), {
    emit: false,
    trailClock: 1 / 120,
  });
  const sample = seekerTrailSample(missile, 1 / 30);
  assert.equal(sample.emit, true);
  assert.ok(sample.trailClock >= 0 && sample.trailClock < 0.03);
  assert.equal(seekerTrailHasRoom(23), true);
  assert.equal(seekerTrailHasRoom(24), false);
  assert.deepEqual(steerSeeker(missile, null, 1 / 60), { vx: 330, vy: 0 });
});
test("projectile impact cue ownership gives a seeker exactly one explosion semantic", () => {
  assert.equal(projectileImpactCue("pulse"), "impact");
  assert.equal(projectileImpactCue("laser"), "impact");
  assert.equal(projectileImpactCue("missile"), "boom");
});
test("multiple same-frame lethal boss hits produce one atomic defeat", () => {
  const boss = { hp: 3, defeated: false };
  assert.deepEqual(applyBossHit(boss, 7), { hit: true, defeated: true });
  assert.equal(boss.hp, 0);
  assert.deepEqual(applyBossHit(boss, 7), { hit: false, defeated: false });
  assert.equal(boss.hp, 0);
});
test("terminal completion routes life loss to respawn and final loss to game over", () => {
  assert.equal(terminalFinishAction("life-lost"), "respawn");
  assert.equal(terminalFinishAction("gameover"), "gameover");
  assert.equal(terminalFinishAction("victory"), "victory");
});
test("terminal countdowns are fixed-step deterministic and finish exactly once", () => {
  let victory = startTerminal("victory", 17);
  assert.equal(victory.remaining, 2.2);
  for (let i = 0; i < 131; i++) {
    const q = advanceTerminal(victory, 1 / 60, 17);
    assert.equal(q.finish, false);
    victory = q.state;
  }
  let q = advanceTerminal(victory, 1 / 60, 17);
  assert.equal(q.finish, true);
  victory = q.state;
  q = advanceTerminal(victory, 1, 17);
  assert.equal(q.finish, false);
  assert.equal(q.state.finished, true);
  const loss = startTerminal("gameover", 21);
  assert.equal(loss.remaining, 1.34);
  assert.equal(advanceTerminal(loss, 0.5, 22).cancelled, true);
});
test("victory aftermath particles progress deterministically and expire", () => {
  const p = {
      x: 10,
      y: 20,
      vx: 60,
      vy: -30,
      life: 0.5,
      s: 2,
      color: "#fff",
      kind: "spark",
    },
    a = advanceParticle(p, 1 / 60),
    b = advanceParticle(p, 1 / 60);
  assert.deepEqual(a, b);
  assert.ok(a.x > p.x && a.y < p.y && a.life < p.life);
  let q = p;
  for (let i = 0; i < 31; i++) q = advanceParticle(q, 1 / 60);
  assert.ok(q.life <= 0);
});
test("seeker orientation follows curved velocity and forward loss stays stable", () => {
  assert.equal(seekerOrientation({ vx: 330, vy: 0 }), 0);
  assert.ok(
    Math.abs(seekerOrientation({ vx: 0, vy: -330 }) + Math.PI / 2) < 1e-12,
  );
  const missile = { vx: 315, vy: -98 };
  assert.deepEqual(steerSeeker(missile, null, 1 / 60), missile);
  assert.equal(seekerOrientation(missile), Math.atan2(-98, 315));
});
test("runtime capacity guards stay bounded under deterministic soak pressure", () => {
  for (const cap of [24, 80, 180, 260]) {
    const list = [];
    for (let i = 0; i < cap * 20; i++)
      if (listHasRoom(list.length, cap)) list.push(i);
    assert.equal(list.length, cap);
    assert.equal(listHasRoom(list.length, cap), false);
  }
});
test("best score settlement handles first lower and new-best runs exactly once", () => {
  const store = new Map(),
    storage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
  const first = settleRunResult({ score: 1180 }, storage);
  assert.deepEqual(first, {
    score: 1180,
    previousBest: 0,
    best: 1180,
    newBest: true,
  });
  assert.equal(settleRunResult({ score: 999, settled: first }, storage), first);
  const lower = settleRunResult({ score: 900 }, storage);
  assert.deepEqual(lower, {
    score: 900,
    previousBest: 1180,
    best: 1180,
    newBest: false,
  });
  const higher = settleRunResult({ score: 3000 }, storage);
  assert.deepEqual(higher, {
    score: 3000,
    previousBest: 1180,
    best: 3000,
    newBest: true,
  });
  assert.equal(readBestScore(storage), 3000);
});
test("best score storage is guarded and previews never persist", () => {
  const blocked = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  assert.equal(readBestScore(blocked), 0);
  assert.deepEqual(settleRunResult({ score: 500 }, blocked), {
    score: 500,
    previousBest: 0,
    best: 500,
    newBest: true,
  });
  let writes = 0;
  const storage = { getItem: () => "9000", setItem: () => writes++ };
  assert.deepEqual(settleRunResult({ score: 25000, preview: true }, storage), {
    score: 25000,
    previousBest: 9000,
    best: 25000,
    newBest: false,
  });
  assert.equal(writes, 0);
});
test("every reset seed reproduces drops and randomized opening attack timing", () => {
  const sample = (r) => [r(), r(), r(), r(), r()];
  const first = sample(mulberry32(RUN_SEED)),
    continued = mulberry32(RUN_SEED);
  continued();
  continued();
  const later = sample(continued),
    restart = sample(mulberry32(RUN_SEED));
  assert.deepEqual(restart, first);
  assert.notDeepEqual(later, first);
});
test("first upgrade survives a life and has one accurate ready cue and key contract", () => {
  const p = { shards: 4, upgrades: [] };
  assert.equal(readyUpgradeCue(p, false), "SPREAD READY · PRESS 1");
  assert.equal(readyUpgradeCue(p, true), null);
  assert.equal(upgradeKeyIndex("Digit1"), 0);
  assert.equal(upgradeKeyIndex("Numpad1"), 0);
  assert.equal(upgradeKeyIndex("Digit2"), 1);
  assert.equal(upgradeKeyIndex("KeyX"), -1);
  assert.equal(applyUpgrade({ ...p, upgrades: [] }, "spread"), true);
});
test("damage attribution owns the actual cause and clears across lives and runs", () => {
  const run = { lastDamageCause: null };
  recordDamageCause(run, "hostile-bullet");
  assert.equal(run.lastDamageCause, "hostile-bullet");
  recordDamageCause(run, "enemy-collision");
  assert.equal(run.lastDamageCause, "enemy-collision");
  clearDamageCause(run);
  assert.equal(run.lastDamageCause, null);
  recordDamageCause(run, "environmental-hazard");
  assert.equal(run.lastDamageCause, "environmental-hazard");
  clearDamageCause(run);
  assert.equal(run.lastDamageCause, null);
});
test("unavailable seeker feedback is deterministic and rate limited until state changes", () => {
  assert.equal(seekerWarningAllowed(-1, 0, false), true);
  assert.equal(seekerWarningAllowed(0, 0, false), false);
  assert.equal(seekerWarningAllowed(0, 1.19, false), false);
  assert.equal(seekerWarningAllowed(0, 1.2, false), true);
  assert.equal(seekerWarningAllowed(0, 0.1, true), false);
});
test("in-place particle advance and stable compaction preserve reference order and values", () => {
  const a = { x: 0, y: 0, vx: 60, vy: 0, life: 0.5 },
    dead = { x: 2, y: 0, vx: 0, vy: 0, life: 0.01 },
    b = { x: 4, y: 0, vx: -60, vy: 0, life: 0.5 },
    list = [a, dead, b];
  advanceParticlesInPlace(list, 1 / 60);
  assert.equal(list.length, 2);
  assert.equal(list[0], a);
  assert.equal(list[1], b);
  assert.deepEqual(
    a,
    advanceParticle({ x: 0, y: 0, vx: 60, vy: 0, life: 0.5 }, 1 / 60),
  );
  const xs = [
    { n: 1, ok: true },
    { n: 2, ok: false },
    { n: 3, ok: true },
  ];
  assert.equal(
    compactInPlace(xs, (q) => q.ok),
    2,
  );
  assert.deepEqual(
    xs.map((q) => q.n),
    [1, 3],
  );
});
test("desktop and touch boost/missile inputs have distinct held contracts", () => {
  assert.equal(inputAction("ShiftLeft"), "boost");
  assert.equal(inputAction("ShiftRight"), "missile");
  assert.equal(inputAction("KeyX"), "missile");
  assert.equal(inputAction("Space"), "fire");
  assert.equal(
    actionHeld({ ShiftLeft: true }, { boost: false }, "missile"),
    false,
  );
  assert.equal(actionHeld({ ShiftRight: true }, {}, "missile"), true);
  assert.equal(actionHeld({ KeyX: true }, {}, "missile"), true);
  assert.equal(actionHeld({}, { missile: true }, "missile"), true);
  assert.equal(actionHeld({}, { boost: true }, "boost"), true);
  assert.equal(actionHeld({ ShiftLeft: true }, {}, "boost"), true);
});
test("boost fixed-step drains, cools, recharges, and accepts standalone thrust", () => {
  let s = createBoostState();
  assert.deepEqual(s, {
    boostEnergy: 1,
    boosting: false,
    boostCooldown: 0,
    boostFlash: 0,
  });
  s = advanceBoostState(s, 1 / 60, true, true);
  assert.equal(s.boosting, true);
  assert.ok(s.boostEnergy < 1);
  assert.ok(s.boostCooldown >= 0.45 && s.boostCooldown <= 0.6);
  assert.equal(boostSpeedFactor(s), 1.6);
  const standalone = advanceBoostState(createBoostState(), 1 / 60, true, true);
  assert.equal(standalone.boosting, true);
  const paused = advanceBoostState(s, 0, true, true);
  assert.deepEqual(paused, s);
  assert.deepEqual(advanceBoostState(s, NaN, true, true), s);
  let depleted = createBoostState();
  for (let i = 0; i < 300; i++)
    depleted = advanceBoostState(depleted, 1 / 60, true, true);
  assert.equal(depleted.boostEnergy, 0);
  assert.equal(depleted.boosting, false);
  assert.equal(boostSpeedFactor(depleted), 1);
  for (let i = 0; i < 30; i++)
    depleted = advanceBoostState(depleted, 1 / 60, false, true);
  assert.equal(depleted.boostEnergy, 0);
  for (let i = 0; i < 220; i++)
    depleted = advanceBoostState(depleted, 1 / 60, false, true);
  assert.equal(depleted.boostEnergy, 1);
});
test("standalone boost produces bounded forward propulsion and rate-stable displacement", () => {
  assert.equal(desiredPropulsionVelocity(0, 0, false, PLAYER_TARGET_SPEED, "x"), 0);
  assert.equal(desiredPropulsionVelocity(0, 0, false, PLAYER_TARGET_SPEED, "y"), 0);
  const target = desiredPropulsionVelocity(0, 0, true, PLAYER_TARGET_SPEED, "x");
  assert.equal(target, PLAYER_TARGET_SPEED * 1.6);
  assert.equal(desiredPropulsionVelocity(0, 0, true, PLAYER_TARGET_SPEED, "y"), 0);
  assert.ok(target > 0 && target <= PLAYER_TARGET_SPEED * 1.6);
  assert.ok(desiredPropulsionVelocity(-1, 0, true, PLAYER_TARGET_SPEED, "x") < 0);
  const run = (hz, boost) => {
    let vx = 0,
      x = 0;
    for (let i = 0; i < hz; i++) {
      const desired = desiredPropulsionVelocity(0, 0, boost, PLAYER_TARGET_SPEED, "x");
      vx = approachVelocity(vx, desired, 1 / hz, boost ? 22 : 16);
      x += vx / hz;
    }
    return { vx, x };
  };
  const idle = run(60, false),
    distances = [30, 60, 120].map((hz) => run(hz, true).x);
  assert.deepEqual(idle, { vx: 0, x: 0 });
  assert.ok(distances.every((x) => x > 480));
  assert.ok(Math.max(...distances) - Math.min(...distances) < 6);
});
test("boost stepping is frame-rate consistent and runtime helper preserves identity", () => {
  const run = (hz) => {
    const s = createBoostState();
    for (let i = 0; i < hz; i++)
      advanceBoostStateInPlace(s, 1 / hz, true, true);
    return s;
  };
  const a = run(30),
    b = run(60),
    c = run(120);
  assert.ok(Math.abs(a.boostEnergy - b.boostEnergy) < 1e-9);
  assert.ok(Math.abs(b.boostEnergy - c.boostEnergy) < 1e-9);
  const s = createBoostState(),
    same = advanceBoostStateInPlace(s, 1 / 60, true, true);
  assert.equal(same, s);
  assert.deepEqual(
    s,
    advanceBoostState(createBoostState(), 1 / 60, true, true),
  );
});
test("authored hero frames expose a visible frame-aware rear thruster origin", () => {
  const player = { x: 130, y: 270 },
    points = [];
  for (let frame = 0; frame < 4; frame++) {
    const q = heroThrusterOrigin(frame, player),
      m = heroMuzzleOrigin(frame, player);
    points.push(q);
    assert.ok(q.x < player.x - 35 && q.x > player.x - 70, `frame ${frame} x`);
    assert.ok(q.y > player.y - 3 && q.y < player.y + 30, `frame ${frame} y`);
    assert.ok(q.x < m.x - 110);
  }
  assert.ok(
    new Set(points.map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`)).size > 1,
  );
});
test("movement trail sampling is stationary-safe, rate-stable, bounded and in-place", () => {
  const samples = (hz, boosting, reduced = false) => {
    const emitter = { trailClock: 0 },
      list = [],
      rnd = mulberry32(7);
    for (let i = 0; i < hz; i++) {
      const count = advanceTrailEmitterInPlace(
        emitter,
        1 / hz,
        boosting,
        true,
        reduced,
      );
      emitMovementTrail(
        list,
        count,
        { x: 100, y: 200 },
        { vx: 180, vy: 30 },
        boosting,
        rnd,
        56,
      );
    }
    return list;
  };
  for (const hz of [30, 60, 120]) {
    const normal = samples(hz, false),
      boost = samples(hz, true);
    assert.ok(normal.length === 30);
    assert.ok(boost.length >= 56 && boost.length <= 60);
    assert.ok(boost.length > normal.length);
  }
  const emitter = { trailClock: 0 };
  assert.equal(advanceTrailEmitterInPlace(emitter, 1, false, false, false), 0);
  const capped = samples(120, true);
  assert.ok(capped.length <= 56);
  const reduced = samples(60, true, true);
  assert.ok(reduced.length >= 30);
  assert.ok(reduced.length < samples(60, true).length);
});
test("movement trails diffuse, fade and compact stably without invalid coordinates", () => {
  const list = [],
    rnd = mulberry32(9);
  emitMovementTrail(
    list,
    8,
    { x: 100, y: 200 },
    { vx: 200, vy: -40 },
    true,
    rnd,
    56,
  );
  const refs = [...list],
    ys = list.map((q) => q.y);
  assert.ok(
    list.every(
      (q) =>
        Number.isFinite(q.x) &&
        Number.isFinite(q.y) &&
        q.life > 0 &&
        q.kind === "movement-trail",
    ),
  );
  const same = advanceMovementTrailsInPlace(list, 1 / 60);
  assert.equal(same, list);
  assert.equal(list[0], refs[0]);
  assert.ok(list.some((q, i) => q.y !== ys[i]));
  for (let i = 0; i < 120; i++) advanceMovementTrailsInPlace(list, 1 / 60);
  assert.equal(list.length, 0);
});
test("boost poof is bounded at the rear origin and travels predominantly backward", () => {
  const list = [],
    rnd = mulberry32(19),
    origin = { x: 84, y: 213 };
  assert.equal(emitBoostPoof(list, origin, { vx: 200, vy: 40 }, rnd, 12, 40), 12);
  assert.equal(list.length, 12);
  assert.ok(list.every((q) => q.kind === "boost-poof"));
  assert.ok(list.every((q) => q.x <= origin.x && q.x >= origin.x - 3));
  assert.ok(list.every((q) => q.vx < -100 && Math.abs(q.vx) > Math.abs(q.vy)));
  assert.equal(emitBoostPoof(list, origin, {}, rnd, 12, 12), 0);
});
test("direct seeker target selection matches combined-list semantics without allocation", () => {
  const missile = { x: 300, y: 250 },
    enemies = [
      { x: 220, y: 20, hp: 2 },
      { x: 700, y: 300, hp: 2 },
      { x: 520, y: 110, hp: 2 },
    ],
    boss = { x: 510, y: 400, hp: 10, defeated: false };
  assert.equal(
    selectSeekerTargetFromLists(missile, enemies, boss),
    selectSeekerTarget(missile, [...enemies, boss]),
  );
  boss.defeated = true;
  assert.equal(selectSeekerTargetFromLists(missile, enemies, boss), enemies[2]);
});
test("seekers cannot acquire enemies still staged beyond the readable arena", () => {
  const missile = { x: 300, y: 250 },
    staged = { x: W + 120, y: 250, hp: 2 },
    entering = { x: W - 8, y: 250, hp: 2 },
    stagedBoss = { x: W + 80, y: 250, hp: 10, defeated: false };
  assert.equal(selectSeekerTarget(missile, [staged]), null);
  assert.equal(selectSeekerTargetFromLists(missile, [staged], null), null);
  assert.equal(selectSeekerTargetFromLists(missile, [staged], stagedBoss), null);
  assert.equal(selectSeekerTarget(missile, [staged, entering]), entering);
  assert.equal(selectSeekerTargetFromLists(missile, [staged, entering], stagedBoss), entering);
});
test("chain tiers cap and normal-enemy scoring use the post-kill multiplier", () => {
  assert.equal(CHAIN_WINDOW, 2.75);
  for (const [kills, multiplier] of [
    [0, 1],
    [2, 1],
    [3, 1.5],
    [5, 1.5],
    [6, 2],
    [9, 2],
    [10, 2.5],
    [14, 2.5],
    [15, 3],
    [999, 3],
  ])
    assert.equal(chainMultiplier(kills), multiplier);
  let chain = createChainState();
  for (let i = 0; i < 3; i++) chain = registerChainKill(chain);
  assert.deepEqual(chain, {
    kills: 3,
    remaining: 2.75,
    multiplier: 1.5,
    maxChain: 3,
    maxMultiplier: 1.5,
  });
  assert.equal(scoreAward("enemy", 181, chain.multiplier), 272);
  assert.equal(scoreAward("pickup", 400, 3), 400);
  assert.equal(scoreAward("boss", 25000, 3), 25000);
});
test("arcade score bursts preserve earned points, emphasize new combo tiers, and expire in place", () => {
  const ordinary = createArcadeScoreBurst(640, 220, 181, 1, false);
  assert.deepEqual(ordinary, {
    x: 640,
    y: 220,
    age: 0,
    life: 0.72,
    rise: 24,
    text: "+181",
    emphasized: false,
  });
  const combo = createArcadeScoreBurst(700, 260, 272, 1.5, true);
  assert.deepEqual(combo, {
    x: 700,
    y: 260,
    age: 0,
    life: 1.08,
    rise: 28,
    text: "COMBO ×1.5 · +272",
    emphasized: true,
  });
  const list = [ordinary, combo];
  assert.equal(advanceArcadeScoreBurstsInPlace(list, 0.25), list);
  assert.equal(list.length, 2);
  assert.equal(ordinary.age, 0.25);
  assert.equal(ordinary.y, 214);
  assert.equal(combo.y, 253);
  advanceArcadeScoreBurstsInPlace(list, 1);
  assert.equal(list.length, 0);
});
test("chain timer refresh expiry damage reset and restart state are deterministic", () => {
  let chain = registerChainKill(createChainState());
  chain = advanceChain(chain, 2.74);
  assert.equal(chain.kills, 1);
  assert.ok(chain.remaining > 0 && chain.remaining < 0.02);
  chain = registerChainKill(chain);
  assert.equal(chain.remaining, CHAIN_WINDOW);
  chain = advanceChain(chain, CHAIN_WINDOW);
  assert.equal(chain.kills, 0);
  assert.equal(chain.remaining, 0);
  const mastered = registerChainKill({
    ...createChainState(),
    kills: 14,
    maxChain: 14,
    maxMultiplier: 2.5,
  });
  assert.equal(mastered.multiplier, 3);
  assert.deepEqual(resetChain(mastered), {
    ...mastered,
    kills: 0,
    remaining: 0,
    multiplier: 1,
  });
  assert.deepEqual(createChainState(), {
    kills: 0,
    remaining: 0,
    multiplier: 1,
    maxChain: 0,
    maxMultiplier: 1,
  });
});
test("in-place chain stepping preserves identity and exact pure-helper values", () => {
  for (const dt of [0, 1 / 60, 2.75, 4]) {
    const initial = {
        kills: 7,
        remaining: 2.2,
        multiplier: 2,
        maxChain: 9,
        maxMultiplier: 2,
      },
      expected = advanceChain(initial, dt),
      actual = { ...initial },
      identity = advanceChainInPlace(actual, dt);
    assert.equal(identity, actual);
    assert.deepEqual(actual, expected);
  }
});
test("banner hold blocks ordinary callouts allows critical overrides and expires exactly", () => {
  let banner = { text: "", remaining: 0, priority: 0 };
  banner = setBanner(banner, "SPREAD READY · PRESS 1", 3, "upgrade");
  assert.equal(setBanner(banner, "MOLT CORE COLLECTED", 3, "ordinary"), banner);
  banner = setBanner(banner, "WARDEN PHASE 2", 2, "critical");
  assert.equal(banner.text, "WARDEN PHASE 2");
  banner = advanceBanner(banner, 2);
  assert.deepEqual(banner, { text: "", remaining: 0, priority: 0 });
  assert.equal(setBanner(banner, "ENCOUNTER", 2, "ordinary").text, "ENCOUNTER");
});
test("affordable upgrade repeats once after respawn without spamming", () => {
  const p = { shards: 4, upgrades: [] };
  assert.deepEqual(respawnReadyCue(p, false), {
    text: "SPREAD READY · PRESS 1",
    repeated: true,
  });
  assert.deepEqual(respawnReadyCue(p, true), { text: null, repeated: true });
  assert.deepEqual(respawnReadyCue({ shards: 3, upgrades: [] }, false), {
    text: null,
    repeated: false,
  });
  assert.deepEqual(
    respawnReadyCue({ shards: 20, upgrades: ["spread"] }, false),
    { text: "MISSILES READY · PRESS 2", repeated: true },
  );
});
test("non-allocating enemy attack predicate preserves literal membership semantics", () => {
  for (const pattern of [
    "aim",
    "sentinel",
    "turret",
    "skim",
    "elite",
    "sine",
    "dart",
    "mine",
    "ram",
    null,
  ])
    assert.equal(
      enemyUsesRangedAttack(pattern),
      ["aim", "sentinel", "turret", "skim", "elite", "sine", "dart"].includes(pattern),
    );
});
test("strict reach boundaries intersect every authored muzzle frame", () => {
  for (const hitHeight of [20, 28, 34, 56, 78, 92]) {
    const range = enemyCenterReachRange(hitHeight, 68, 472);
    for (let frame = 0; frame < 4; frame++) {
      const q = heroFramePlacement(frame);
      for (const [playerY, limit] of [
        [68 - q.dy, range.top],
        [472 - (q.dy + q.height), range.bottom],
      ]) {
        const muzzleY = heroMuzzleOrigin(frame, { x: 0, y: playerY }).y;
        assert.equal(
          hit(
            { x: 500, y: muzzleY, w: 14, h: 4 },
            { x: 500, y: limit, w: 40, h: hitHeight },
            2,
          ),
          true,
          `${hitHeight}/${frame}/${limit}`,
        );
      }
    }
  }
});
test("mount preview distance targets the visible inspection band", () => {
  for (const distance of [9300, 11700, 15800, 17400]) {
    const world = landmarkPreviewDistance(distance),
      x = W + (distance - world) * 0.78;
    assert.ok(x >= 620 && x <= 760);
  }
});
test("pixel death chunks are deterministic in-place finite and remain visible through fade", () => {
  const p = { x: 105, y: 270 },
    a = createPixelDeathChunks(p, 2),
    b = createPixelDeathChunks(p, 2);
  assert.deepEqual(a, b);
  assert.equal(a.length, 60);
  const first = a[0];
  assert.equal(advancePixelDeathChunksInPlace(a, 0.55), a);
  assert.equal(a[0], first);
  assert.ok(
    a.length > 0 &&
      a.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)),
  );
  advancePixelDeathChunksInPlace(a, 0.5);
  assert.ok(a.length > 0);
  assert.equal(pixelDeathMosaic(0.55), 0);
  assert.ok(pixelDeathMosaic(1.05) > 0 && pixelDeathMosaic(1.05) < 0.92);
});
test("damage stepping tiers emit one bounded spark and arcs expire in place", () => {
  for (const [tier, interval] of [
    [0, 0],
    [1, 0.68],
    [2, 0.32],
  ]) {
    const e = { damageTier: tier, damageClock: 0, hitArcRemaining: 0.09 };
    assert.equal(
      advanceEnemyDamageInPlace(e, interval || 1, true),
      tier ? 1 : 0,
    );
    assert.equal(e.hitArcRemaining, 0);
    assert.ok(Number.isFinite(e.damageClock));
  }
  const capped = { damageTier: 2, damageClock: 0 };
  assert.equal(advanceEnemyDamageInPlace(capped, 1, false), 0);
  assert.equal(advanceEnemyDamageInPlace(capped, 0, true), 1);
});
test("paired attacks delay exactly one second release and cancel unreadable state", () => {
  const e = { pendingShots: 1, pendingShotDelay: 0.11 };
  assert.equal(advancePairedAttackInPlace(e, 0.09, true, true), 0);
  assert.equal(advancePairedAttackInPlace(e, 0.03, true, true), 1);
  assert.equal(advancePairedAttackInPlace(e, 0.2, true, true), 0);
  const cancelled = { pendingShots: 1, pendingShotDelay: 0.1 };
  assert.equal(advancePairedAttackInPlace(cancelled, 0.02, false, true), 0);
  assert.equal(cancelled.pendingShots, 0);
});
test("arc lancer waits after readability then dashes once and releases after recovery", () => {
  const e = { x: 1000, readableW: 138, w: 72 };
  for (let i = 0; i < 30; i++)
    assert.equal(advanceArcLancerInPlace(e, 1 / 60, false).dash, false);
  let dashes = 0,
    releases = 0;
  for (let i = 0; i < 90; i++) {
    const q = advanceArcLancerInPlace(e, 1 / 60, true);
    dashes += q.dash ? 1 : 0;
    releases += q.release ? 1 : 0;
  }
  assert.ok(dashes >= 20 && dashes <= 28);
  assert.equal(releases, 1);
  assert.equal(e.lancerShot, true);
});
test("arc lancer rearms after recovery and cooldown scaling changes repeated attack tempo", () => {
  const simulate = (cooldownFactor) => {
    const e = { x: 760, readableW: 138, w: 72, cooldownFactor };
    let releases = 0;
    for (let i = 0; i < 600; i++)
      releases += advanceArcLancerInPlace(e, 1 / 60, true).release ? 1 : 0;
    return { e, releases };
  };
  const fast = simulate(0.72), slow = simulate(1.2);
  assert.ok(fast.releases >= 4, `fast lancer releases=${fast.releases}`);
  assert.ok(slow.releases >= 3, `slow lancer releases=${slow.releases}`);
  assert.ok(fast.releases > slow.releases);
  assert.ok(["windup", "dash", "recovery"].includes(fast.e.lancerPhase));
  assert.ok(Number.isFinite(fast.e.phaseClock));
});
test("bulwark guard cycles intrinsically regardless of formation behavior", () => {
  const sample = (behavior) => {
    const enemy = { type: "bulwark", behavior, guardClock: 0 };
    let open = 0, closed = 0;
    for (let i = 0; i < 600; i++) {
      advanceBulwarkGuardInPlace(enemy, 1 / 60);
      enemy.shieldClosed ? closed++ : open++;
    }
    return { enemy, open, closed };
  };
  const aimed = sample("measured-aim"), escort = sample("shield-escort");
  assert.ok(aimed.open > 0 && aimed.closed > 0);
  assert.deepEqual(
    [aimed.open, aimed.closed],
    [escort.open, escort.closed],
  );
  assert.ok(aimed.enemy.guardClock >= 0 && aimed.enemy.guardClock < 2.15);
});
test("warden anchor switches immediately between linked support and restrained pursuit", () => {
  const anchor = { type: "warden-anchor", x: 720, y: 180, base: 180, age: 1, hp: 10 },
    ally = { type: "weaver", x: 680, y: 210, hp: 3 },
    enemies = [anchor, ally];
  assert.equal(selectAnchorTarget(anchor, enemies), ally);
  assert.equal(anchorProtectedDamage(8, 4, true), 6);
  const linked = advanceWardenAnchorInPlace(anchor, 1 / 60, 340, true);
  assert.equal(linked.mode, "support");
  assert.equal(linked.speed, -48);
  ally.hp = 0;
  assert.equal(selectAnchorTarget(anchor, enemies), null);
  const initialError = Math.abs(anchor.y - 340);
  let pursuitDistance = 0;
  for (let i = 0; i < 180; i++) {
    const q = advanceWardenAnchorInPlace(anchor, 1 / 60, 340, false);
    assert.equal(q.mode, "pursuit");
    pursuitDistance += Math.abs(q.speed) / 60;
  }
  assert.ok(Math.abs(anchor.y - 340) < initialError);
  assert.ok(pursuitDistance > (48 * 180) / 60);
  ally.hp = 3;
  anchor.anchorTarget = ally;
  assert.equal(advanceWardenAnchorInPlace(anchor, 1 / 60, 340, true).mode, "support");
});
test("boss hits advance score and phase breaks add a discrete arcade bonus", () => {
  assert.equal(bossHitScore(1, 1, 1), 12);
  assert.equal(bossHitScore(4, 1, 2), 1548);
  assert.equal(bossHitScore(3, 2, 3), 1536);
  assert.equal(bossHitScore(0, 1, 2), 0);
});
test("generated enemy full visual bodies clamp inside the open combat band", () => {
  const { top, bottom } = GENERATED_COMBAT_BOUNDS;
  const hitHeights = {
    interceptor: 20,
    splitter: 30,
    bulwark: 38,
    weaver: 26,
    "rift-manta": 56,
    "arc-lancer": 28,
    "null-sower": 52,
    "warden-anchor": 90,
    "x1x-leech": 30,
  };
  for (const [type, hitHeight] of Object.entries(hitHeights)) {
    const renderHeight = ENEMY_RENDER_SIZES[type][1];
    for (const requested of [-200, 900]) {
      const y = clampEnemyVisualY(requested, hitHeight, renderHeight, top, bottom);
      assert.ok(y - renderHeight / 2 >= top - 1e-9, `${type} ceiling`);
      assert.ok(y + renderHeight / 2 <= bottom + 1e-9, `${type} floor`);
    }
  }
  const pair = [
    { type: "rift-manta", x: 600, y: top + 73, w: 78, h: 56, readableH: 142, hp: 5 },
    { type: "rift-manta", x: 600, y: top + 73, w: 78, h: 56, readableH: 142, hp: 5 },
  ];
  separateEnemyBodiesInPlace(pair, {
    top,
    bottom,
    maxPush: 3,
    useReadableBounds: true,
  });
  assert.ok(pair.every((enemy) => enemy.y - enemy.readableH / 2 >= top - 1e-9));
  assert.ok(pair.every((enemy) => enemy.y + enemy.readableH / 2 <= bottom + 1e-9));
  const visualPair = [
    { type: "interceptor", x: 700, y: 180, w: 38, h: 20, readableW: 108, readableH: 52, hp: 2 },
    { type: "rift-manta", x: 710, y: 259, w: 78, h: 56, readableW: 144, readableH: 142, hp: 5 },
  ];
  for (let i = 0; i < 12; i++)
    separateEnemyBodiesInPlace(visualPair, {
      top,
      bottom,
      maxPush: 3,
      maxDisplacement: 32,
      useReadableBounds: true,
      useReadableBodies: true,
    });
  const [fighter, manta] = visualPair,
    separatedX = Math.abs(fighter.x - manta.x) >= (fighter.readableW + manta.readableW) / 2 - 1,
    separatedY = Math.abs(fighter.y - manta.y) >= (fighter.readableH + manta.readableH) / 2 - 1;
  assert.ok(separatedX || separatedY, "preview full sprites must not overlap");
  for (let frame = 0; frame < 3; frame++) {
    const placement = heroFramePlacement(frame);
    for (const requested of [-200, 900]) {
      const player = clampPlayerToVisual(120, requested, placement, {
        left: 0,
        right: W,
        top,
        bottom,
      });
      const body = visualBounds(player.x, player.y, placement);
      assert.ok(body.top >= top - 1e-9, `player ${frame} ceiling`);
      assert.ok(body.bottom <= bottom + 1e-9, `player ${frame} floor`);
    }
  }
});
test("null sower seed slows, bursts once, and emits a bounded three-petal fan", () => {
  const seed = { x: 640, y: 270, vx: -118, fuse: 0.2, burst: false };
  assert.equal(advanceNullSeedInPlace(seed, 0.1), false);
  assert.ok(seed.vx > -118 && seed.vx < -38);
  assert.equal(advanceNullSeedInPlace(seed, 0.11), true);
  assert.equal(advanceNullSeedInPlace(seed, 1), false);
  const petals = nullSowerBurst(seed, 1.2);
  assert.equal(petals.length, 3);
  assert.deepEqual(petals.map((petal) => petal.kind), [
    "void-petal",
    "void-petal",
    "void-petal",
  ]);
  assert.ok(petals.every((petal) => petal.vx < 0 && Number.isFinite(petal.vy)));
  assert.ok(petals[0].vy < 0 && petals[1].vy === 0 && petals[2].vy > 0);
});
test("critical warning rearms after repair semantics and excludes shields", () => {
  let armed = true,
    q = criticalWarningTransition(2, 1, armed);
  assert.equal(q.trigger, true);
  armed = q.armed;
  q = criticalWarningTransition(1, 1, armed);
  assert.equal(q.trigger, false);
  armed = criticalWarningTransition(1, 3, armed).armed;
  assert.equal(armed, true);
  assert.equal(criticalWarningTransition(2, 1, armed).trigger, true);
  assert.equal(criticalWarningTransition(3, 3, true).trigger, false);
});
test("render interpolation is exact allocation-free scalar sampling", () => {
  assert.equal(interpolateScalar(10, 30, 0), 10);
  assert.equal(interpolateScalar(10, 30, 0.5), 20);
  assert.equal(interpolateScalar(10, 30, 1), 30);
  assert.equal(interpolateScalar(undefined, 30, 0.5), 30);
  const q = syncPreviousPosition({ x: 7, y: 9 });
  assert.deepEqual(q, { x: 7, y: 9, px: 7, py: 9 });
  const game = {
    worldDistance: 20,
    player: { x: 1, y: 2 },
    enemies: [{ x: 3, y: 4 }],
    boss: { x: 5, y: 6 },
    pbullets: [],
    ebullets: [],
    pickups: [],
    hazards: [],
    particles: [],
    movementTrails: [],
  };
  capturePreviousPositions(game);
  assert.equal(game.pWorldDistance, 20);
  assert.deepEqual(
    [game.player.px, game.enemies[0].py, game.boss.px],
    [1, 4, 5],
  );
});
test("boost activation is one bounded rising-edge burst and reset-safe", () => {
  const p = {
    x: 100,
    y: 200,
    boostEnergy: 1,
    boosting: false,
    boostKick: 0,
    boostLatch: false,
  };
  assert.equal(boostActivationBurst(p, true, true), true);
  assert.equal(p.boostKick, 0.2);
  assert.equal(boostActivationBurst(p, true, true), false);
  assert.equal(boostActivationBurst(p, false, true), false);
  assert.equal(boostActivationBurst(p, true, true), true);
  p.boostEnergy = 0;
  p.boostLatch = false;
  assert.equal(boostActivationBurst(p, true, true), false);
  resetBoostActivation(p);
  assert.deepEqual(
    [p.boostKick, p.boostLatch, p.boostAudioCue],
    [0, false, false],
  );
});
test("neutral Shift and touch boost requests activate while missile controls remain separate", () => {
  for (const request of [
    actionHeld({ ShiftLeft: true }, {}, "boost"),
    actionHeld({}, { boost: true }, "boost"),
  ]) {
    const p = { boostEnergy: 1, boostLatch: false, boostKick: 0 };
    assert.equal(boostActivationBurst(p, request, request), true);
    advanceBoostStateInPlace(p, 1 / 60, request, request);
    assert.equal(p.boosting, true);
  }
  assert.equal(actionHeld({ ShiftLeft: true }, {}, "missile"), false);
  assert.equal(actionHeld({}, { boost: true }, "missile"), false);
});
test("fresh run and all life deaths honor the exact three-life contract", () => {
  let run = createRunState();
  assert.equal(run.lives, 3);
  assert.equal(resolveDeath(run), "life-lost");
  assert.equal(run.lives, 2);
  assert.equal(resolveDeath(run), "life-lost");
  assert.equal(run.lives, 1);
  assert.equal(resolveDeath(run), "gameover");
  assert.equal(run.lives, 0);
  run = restartRun();
  assert.equal(run.lives, 3);
});
test("approved pixel death public behavior remains locked", () => {
  const chunks = createPixelDeathChunks({ x: 105, y: 270 }, 0);
  assert.equal(chunks.length, 60);
  assert.deepEqual(
    [...new Set(chunks.map((q) => q.color))],
    ["#efffff", "#ffd05b", "#17143c", "#4b78d8", "#66f7e8"],
  );
  assert.ok(chunks.every((q) => q.life === 1.2));
  assert.equal(startTerminal("gameover", 4).remaining, 1.34);
  assert.deepEqual([pixelDeathMosaic(0.72), pixelDeathMosaic(1.27)], [0, 0.92]);
});

test("weapon upgrades preserve strictly faster boss damage progression",()=>{
  const starter=playerShotDamage(0,false,false,false),
    spread=starter+playerShotDamage(-.13,false,false,false)+playerShotDamage(.13,false,false,false),
    laser=[-.13,0,.13].reduce((sum,angle)=>sum+playerShotDamage(angle,true,false,false),0),
    overdriveLaser=[-.13,0,.13].reduce((sum,angle)=>sum+playerShotDamage(angle,true,true,false),0);
  assert.ok(starter<spread&&spread<laser&&laser<overdriveLaser);
  assert.ok(Math.ceil(720/starter)>Math.ceil(720/spread));
  assert.ok(Math.ceil(720/spread)>Math.ceil(720/laser));
});
