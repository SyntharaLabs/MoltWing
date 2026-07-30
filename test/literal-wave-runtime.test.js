import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { advanceEnemyAttack, stampEnemyProjectile } from "../js/logic.js";
import {
  buildLevelOneChoreographySchedule,
  campaignEntryX,
  campaignHandoffClock,
  campaignHandoffResidue,
  createCopiedTimeline,
} from "../js/formations.js";
import { difficultyForLevel } from "../js/waves.js";
import * as waves from "../js/waves.js";

const mainSource = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
const renderSource = await readFile(new URL("../js/render.js", import.meta.url), "utf8");

function releaseCooldown(pattern, factor) {
  const begun = advanceEnemyAttack(
    { shot: 0, charge: 0 },
    pattern,
    1 / 60,
    true,
    true,
    factor,
  );
  assert.equal(begun.began, true);
  const released = advanceEnemyAttack(
    begun,
    pattern,
    begun.charge + 1 / 60,
    true,
    true,
    factor,
  );
  assert.equal(released.release, true);
  return released.shot;
}

test("every enemy projectile receives a stable diagnostic identity without changing its payload", () => {
  const projectile = { vx: -175, vy: 8, damage: 1, kind: "bolt" };
  assert.deepEqual(stampEnemyProjectile(projectile, 41, 12.5), {
    ...projectile,
    projectileId: 42,
    createdAt: 12.5,
  });
  assert.deepEqual(stampEnemyProjectile({ ...projectile, createdAt: 9 }, 6, 12.5), {
    ...projectile,
    projectileId: 7,
    createdAt: 9,
  });
});

test("every level presents exactly one unmistakable Wave 1 elite without changing roster size", () => {
  for (let level = 1; level <= 100; level++) {
    const schedule = buildLevelOneChoreographySchedule(level),
      entries = schedule.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)),
      elites = entries.filter((entry) => entry.baseType === "elite");
    assert.equal(entries.length, 76, `Wave ${level} roster`);
    assert.equal(elites.length, 1, `Wave ${level} elite count`);
    assert.equal(elites[0].type, "elite", `Wave ${level} elite silhouette`);
  }
});

test("later waves hand off to the next group as soon as the field is cleared", () => {
  const schedule = buildLevelOneChoreographySchedule(2),
    timeline = createCopiedTimeline(schedule),
    leavingStragglers = [{ x: 300 }, { x: 480 }],
    rightEdgeSweep = [{ x: 1010 }, { x: 1080 }, { x: 1120 }],
    // still entering from off-screen right
    rightEdgeTimeline = { events: [{ at: 11, id: "chevron", entries: [] }], cursor: 0 },
    crowdedEngagement = Array.from({ length: 9 }, (_, i) => ({ x: 180 + i * 40 })),
    nextAt = timeline.events[0].at;
  assert.equal(campaignHandoffClock({
    level: 1, levelTime: nextAt - 1, timeline, enemies: leavingStragglers,
  }), nextAt - 1, "Wave 1 is immutable");
  assert.equal(campaignHandoffClock({
    level: 2, levelTime: nextAt - 1, timeline, enemies: [],
  }), nextAt, "an empty field never waits out the authored gap");
  assert.equal(campaignHandoffClock({
    level: 2, levelTime: nextAt - 1, timeline, enemies: crowdedEngagement,
  }), nextAt - 1, "a healthy active formation is not crowded by an early release");
  assert.equal(campaignHandoffClock({
    level: 2, levelTime: nextAt - 1, timeline, enemies: leavingStragglers,
  }), nextAt, "the next group enters while the last stragglers fly out");
  for (const level of [2, 3, 4, 10, 100])
    assert.equal(campaignHandoffClock({
      level, levelTime: 8, timeline: rightEdgeTimeline, enemies: rightEdgeSweep,
    }), 8, `Wave ${level} preserves the authored handoff while a group is still entering`);
  assert.ok(campaignHandoffResidue(20) > campaignHandoffResidue(2),
    "later waves keep more groups overlapping on screen");
  assert.equal(campaignHandoffClock({
    level: 2, levelTime: 84, timeline: { events: [], cursor: 0 }, enemies: [],
    exhaustedAt: schedule.prebossAt,
  }), schedule.prebossAt, "an exhausted timeline advances to the recovery window, not dead air");
  assert.equal(schedule.boss.bossAt, 95, "the authored boss arrival remains the upper bound");
  assert.match(mainSource, /handoffClock = campaignHandoffClock\(\{/);
  assert.match(mainSource, /if \(handoffClock > a\.levelTime\) a\.levelTime = handoffClock/);
});

test("every wave stages its opening group off the right edge exactly like Wave 1", () => {
  assert.equal(campaignEntryX(1000), 1178, "authored staging translates into world space");
  assert.equal(campaignEntryX(1160), 1338, "formation spacing is preserved");
  assert.ok(campaignEntryX(1000) > 1138, "openers start off-screen instead of popping in");
  assert.match(mainSource, /campaignEntryX\(entry\.x\)/);
});

test("enemy projectile volume is eased by cadence only across Waves 1-100", () => {
  assert.equal(waves.ENEMY_PROJECTILE_VOLUME, 0.8);
  for (const level of [1, 2, 6, 25, 50, 100]) {
    const difficulty = difficultyForLevel(level),
      safe = Math.min(100, level),
      budget = 1 + (safe - 1) ** 1.05 / 20,
      originalFireRate = 0.75 * budget ** 0.35,
      originalBossFireRate = 0.75 * budget ** 0.15;
    assert.equal(difficulty.fireRate, originalFireRate * 0.8, `Wave ${level} ordinary cadence`);
    assert.equal(difficulty.cooldown, (1 / difficulty.fireRate) * (1 + difficulty.earlyRelief),
      `Wave ${level} ordinary interval`);
    assert.equal(difficulty.bossFireRate, originalBossFireRate * 0.8, `Wave ${level} boss cadence`);
    assert.equal(difficulty.move, 0.8 * budget ** 0.2, `Wave ${level} movement unchanged`);
    assert.equal(difficulty.projectile, 0.75 * budget ** 0.2, `Wave ${level} projectile speed unchanged`);
    assert.equal(difficulty.enemyHp, 0.75 * budget ** 0.6, `Wave ${level} enemy HP unchanged`);
    assert.equal(difficulty.bossHp, 0.75 * budget ** 0.5, `Wave ${level} boss HP unchanged`);
    assert.equal(difficulty.densityBonus, 0, `Wave ${level} enemy density unchanged`);
  }
});

test("one bounded threat budget rises smoothly through Wave 100 without compounding every axis", () => {
  let previous = null;
  for (let level = 1; level <= 100; level++) {
    const expectedBudget = 1 + (level - 1) ** 1.05 / 20,
      difficulty = difficultyForLevel(level);
    assert.ok(Math.abs(difficulty.budget - expectedBudget) < 1e-12, `Wave ${level} budget`);
    assert.equal(difficulty.pressure, difficulty.budget, `Wave ${level} reports the total budget`);
    assert.equal(difficulty.move, 0.8 * difficulty.budget ** 0.2, `Wave ${level} traversal allocation`);
    assert.equal(difficulty.fireRate, 0.75 * difficulty.budget ** 0.35 * waves.ENEMY_PROJECTILE_VOLUME,
      `Wave ${level} fire-rate allocation`);
    assert.equal(difficulty.cooldown, (1 / difficulty.fireRate) * (1 + difficulty.earlyRelief),
      `Wave ${level} firing interval`);
    assert.equal(difficulty.projectile, 0.75 * difficulty.budget ** 0.2, `Wave ${level} projectile allocation`);
    assert.equal(difficulty.enemyHp, 0.75 * difficulty.budget ** 0.6, `Wave ${level} durability allocation`);
    assert.equal(difficulty.bossHp, 0.75 * difficulty.budget ** 0.5, `Wave ${level} boss allocation`);
    assert.equal(difficulty.bossFireRate, 0.75 * difficulty.budget ** 0.15 * waves.ENEMY_PROJECTILE_VOLUME,
      `Wave ${level} boss cadence allocation`);
    assert.equal(difficulty.hpBonus, 0, `Wave ${level} choreography HP`);
    assert.equal(difficulty.densityBonus, 0, `Wave ${level} choreography density`);
    if (previous) {
      assert.ok(difficulty.budget > previous.budget, `Wave ${level} is harder than Wave ${level - 1}`);
      assert.ok(difficulty.budget / previous.budget <= 1.06, `Wave ${level} has no cliff`);
      assert.ok(difficulty.enemyHp > previous.enemyHp, `Wave ${level} durability rises`);
      assert.ok(difficulty.fireRate > previous.fireRate, `Wave ${level} cadence rises`);
      assert.ok(difficulty.projectile > previous.projectile, `Wave ${level} projectile speed rises`);
      if (level > 2)
        assert.ok(difficulty.cooldown < previous.cooldown, `Wave ${level} cooldown falls`);
    }
    previous = difficulty;
  }
  assert.deepEqual(difficultyForLevel(1000), difficultyForLevel(100), "reaction pressure caps at Wave 100");
  assert.equal(difficultyForLevel(1).fireRate, 0.75 * waves.ENEMY_PROJECTILE_VOLUME,
    "Wave 1 cadence receives only the global projectile-volume reduction");
  assert.equal(difficultyForLevel(1).projectile, 0.75, "accepted Wave 1 projectile speed is unchanged");
  assert.equal(difficultyForLevel(1).enemyHp, 0.75, "accepted Wave 1 durability is unchanged");
  assert.ok(difficultyForLevel(2).move > 0.8, "later waves close distance faster than Wave 1");
  assert.ok(difficultyForLevel(3).move > difficultyForLevel(2).move, "traversal keeps climbing");
  assert.ok(difficultyForLevel(1000).move > 1.1 && difficultyForLevel(1000).move <= 1.25, "late traversal stays controllable");
  assert.ok(difficultyForLevel(100).cooldown > 0.6, "late fire cadence remains readable");
  assert.ok(difficultyForLevel(100).projectile < 1.3, "late projectile speed remains dodgeable");
  assert.ok(difficultyForLevel(10).enemyHp / difficultyForLevel(1).enemyHp > 1.25, "Wave 10 is meaningfully tougher than Wave 1");
  assert.ok(difficultyForLevel(25).enemyHp / difficultyForLevel(1).enemyHp > 1.6, "Wave 25 demands real pressure");
  assert.ok(difficultyForLevel(100).enemyHp / difficultyForLevel(1).enemyHp > 2.5, "late waves demand the earned arsenal");
});

test("copied roster durability gains are staggered without changing Wave 1 HP", () => {
  const baseHp = { dart: 2, orb: 4, turret: 8, mine: 4, rammer: 7, skimmer: 5, elite: 65 };
  let previous = null,
    growthWaves = 0;
  for (let level = 1; level <= 100; level++) {
    const entries = buildLevelOneChoreographySchedule(level).events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)),
      values = entries.map((entry) => waves.enemyHealthForLevel(baseHp[entry.baseType], level, entry.healthPhase)),
      total = values.reduce((sum, hp) => sum + hp, 0);
    assert.equal(entries.length, 76, `Wave ${level} roster`);
    assert.ok(entries.every((entry) => entry.healthPhase >= 0 && entry.healthPhase < 1), `Wave ${level} phases`);
    if (level === 1)
      entries.forEach((entry, index) =>
        assert.equal(values[index], Math.max(1, Math.round(baseHp[entry.baseType] * 0.75)), `Wave 1 ${entry.enemyId}`));
    if (previous) {
      values.forEach((hp, index) => assert.ok(hp >= previous.values[index], `Wave ${level} actor ${index} cannot lose HP`));
      assert.ok(total >= previous.total, `Wave ${level} total durability cannot fall`);
      assert.ok(total / previous.total <= 1.05, `Wave ${level} has no roster-wide HP cliff`);
      growthWaves += Number(total > previous.total);
    }
    previous = { values, total };
  }
  assert.ok(growthWaves >= 40, `durability should progress across many waves, saw ${growthWaves}`);
  assert.ok(previous.total >= 900, `Wave 100 must account for the permanent arsenal, saw ${previous.total}`);
  assert.match(mainSource, /enemyHealthForLevel\(baseHp, a\.level, entry\.healthPhase\)/);
  assert.equal(difficultyForLevel(1).move, 0.8, "Wave 1 traversal is untouched");
  assert.ok(difficultyForLevel(100).cooldown < difficultyForLevel(1).cooldown);
});

test("boss roster is normalized to the same bounded level-relative pressure curve", () => {
  const baselineRates = [6 / (0.55 + 1.8), 7 / (0.38 + 1.4), 14 / (0.44 + 1.25)],
    baselineMean = baselineRates.reduce((sum, rate) => sum + rate, 0) / baselineRates.length;
  let previousEffectivePressure = 0;
  assert.equal(typeof waves.bossPatternForLevel, "function");
  for (let level = 2; level <= 100; level++) {
    const id = waves.selectBoss(level),
      cadence = difficultyForLevel(level).bossFireRate / difficultyForLevel(1).bossFireRate,
      rates = [1, 2, 3].map((phase) => {
        const pattern = waves.bossPatternForLevel(id, phase, 270, level),
          boss = { x: 780, y: 270, emitter: [-140, 0], attackEpoch: 1 },
          emitted = Math.max(...[0, 0.7, 1.4, 2.1].map((age) => waves.bossProjectiles(id, phase, age, boss, 270).length));
        assert.ok(pattern.cooldown >= 0.5, `Wave ${level} ${id} phase ${phase} recovery floor`);
        assert.equal(pattern.telegraph, waves.bossPattern(id, phase, 270).telegraph, `Wave ${level} telegraph preserved`);
        return emitted / (pattern.telegraph + pattern.cooldown);
      }),
      mean = rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
      target = baselineMean * cadence * waves.ENEMY_PROJECTILE_VOLUME,
      originalPressure = waves.bossAttackPressureForLevel(id, level, 1),
      health = waves.bossHealthForLevel(id, level),
      weakMultiplier = waves.bossProfile(id).weakPoint.multiplier,
      effectivePressure = (health / weakMultiplier) * waves.bossAttackPressureForLevel(id, level);
    assert.ok(mean / target >= 0.75 && mean / target <= 1.05, `Wave ${level} ${id} bounded cadence ${mean}/${target}`);
    assert.ok(Math.abs(waves.bossAttackPressureForLevel(id, level) / originalPressure - waves.ENEMY_PROJECTILE_VOLUME) < 1e-12,
      `Wave ${level} ${id} receives only the global projectile-volume reduction`);
    assert.ok(health >= 250 && health <= 1800, `Wave ${level} ${id} bounded HP ${health}`);
    assert.ok(effectivePressure > previousEffectivePressure, `Wave ${level} effective boss pressure rises`);
    previousEffectivePressure = effectivePressure;
  }
  assert.match(mainSource, /bossPlan\(a\.id, a\.phase, e\.player\.y, e\.progression\.level\)/);
  assert.match(mainSource, /bossCycle\(a, a\.id, a\.phase, i\.changed \? 0 : t, l, e\.progression\.level\)/);
});

test("non-shooting and surface roles never masquerade as unrelated fighter ships", () => {
  for (let level = 2; level <= 10; level++) {
    const entries = buildLevelOneChoreographySchedule(level).events.flatMap((event) => event.entries.filter((e) => !e.reinforcement));
    for (const entry of entries.filter((actor) => ["mine", "rammer", "turret"].includes(actor.baseType)))
      assert.equal(entry.type, entry.baseType, `${level}:${entry.baseType} visual role`);
    for (const entry of entries.filter((actor) => actor.surface))
      assert.equal(entry.type, entry.baseType, `${level}:surface visual role`);
    assert.ok(entries.some((entry) => entry.type !== entry.baseType), `level ${level} still has compatible visual variety`);
  }
});

test("Wave 1 skimmer formations always retain directional formation silhouettes", () => {
  const directionalTypes = new Set(["dart", "interceptor", "skimmer", "weaver"]);
  for (let level = 2; level <= 256; level++) {
    const skimmers = buildLevelOneChoreographySchedule(level).events
      .flatMap((event) => event.entries.filter((e) => !e.reinforcement))
      .filter((entry) => entry.baseType === "skimmer");
    assert.equal(skimmers.length, 13, `Wave ${level} keeps both Wave 1 skimmer formations`);
    for (const entry of skimmers)
      assert.ok(directionalTypes.has(entry.type), `Wave ${level} skimmer cannot use ${entry.type} orb-like art`);
  }
});

test("later waves add bounded aim patterns without changing the Wave 1 attack template", () => {
  const reference = buildLevelOneChoreographySchedule(2).events.map((event) =>
    [event.at, event.id, event.entries.filter((e) => !e.reinforcement).map((entry) => [entry.x, entry.y, entry.pattern, entry.baseType])]);
  const waveTwo = buildLevelOneChoreographySchedule(2).events.flatMap((event) => event.entries.filter((e) => !e.reinforcement));
  assert.ok(waveTwo.every((entry) => (entry.attackOffset || 0) === 0), "accepted Wave 2 stays unchanged");
  for (let level = 3; level <= 10; level++) {
    const schedule = buildLevelOneChoreographySchedule(level);
    assert.deepEqual(
      schedule.events.map((event) =>
        [event.at, event.id, event.entries.filter((e) => !e.reinforcement).map((entry) => [entry.x, entry.y, entry.pattern, entry.baseType])]),
      reference,
      `Wave ${level} keeps Wave 1 timing, geometry, movement, and attack roles`,
    );
    const entries = schedule.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)),
      ranged = entries.filter((entry) => ["sine", "aim", "skim", "elite"].includes(entry.pattern)),
      nonRanged = entries.filter((entry) => !["sine", "aim", "skim", "elite"].includes(entry.pattern));
    assert.ok(ranged.some((entry) => Math.abs(entry.attackOffset || 0) > 0), `Wave ${level} has slight aim variation`);
    assert.ok(ranged.every((entry) => Math.abs(entry.attackOffset || 0) <= 0.07), `Wave ${level} aim variation is bounded`);
    assert.ok(nonRanged.every((entry) => (entry.attackOffset || 0) === 0), `Wave ${level} preserves non-shooting and defense roles`);
  }
  assert.match(mainSource, /attackOffset: entry\.attackOffset/);
  assert.match(mainSource, /const attackOffset = Number\(n\.attackOffset\) \|\| 0/);
});

test("later-wave aim templates vary deterministically per encounter without a short global period", () => {
  const signatures = new Set();
  for (let level = 3; level <= 1002; level++) {
    const schedule = buildLevelOneChoreographySchedule(level),
      repeated = buildLevelOneChoreographySchedule(level),
      signature = schedule.events.map((event) =>
        event.entries.filter((e) => !e.reinforcement).map((entry) => entry.attackOffset || 0).join(",")).join("|");
    assert.deepEqual(schedule.events, repeated.events, `Wave ${level} is deterministic`);
    signatures.add(signature);
  }
  assert.ok(signatures.size >= 900, `${signatures.size} encounter-scoped aim signatures`);
});

test("Wave 1's eased firing interval reaches the live attack scheduler", () => {
  const eased = releaseCooldown("sine", difficultyForLevel(1).cooldown),
    baseline = releaseCooldown("sine", 1);
  assert.ok(eased > baseline, `${eased} must exceed ${baseline}`);
  assert.ok(Math.abs(eased - baseline / difficultyForLevel(1).fireRate) < 1e-12);
});

test("copied actors use the literal Level 1 runtime type and replacement art only", () => {
  const schedule = buildLevelOneChoreographySchedule(3),
    substitutions = schedule.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement))
      .filter((entry) => entry.type !== entry.baseType);
  assert.ok(substitutions.length > 0);
  assert.match(
    mainSource,
    /f\(entry\.baseType, campaignEntryX\(entry\.x\), entry\.y/,
  );
  assert.match(mainSource, /enemyHealthForLevel\([^,]+, a\.level, entry\.healthPhase\)/);
  assert.doesNotMatch(
    mainSource,
    /spawnIncomingEnemy\(entry\.type, entry\.x, entry\.y/,
  );
  assert.match(mainSource, /visualType: enemy\.visualType/);
  assert.match(mainSource, /worldDistance: e\.worldDistance/);
});

test("enemy renderer selects replacement art but preserves canonical Level 1 role dimensions and states", () => {
  const enemyRenderer = renderSource.slice(
    renderSource.indexOf("function re("),
    renderSource.indexOf("function fe("),
  );
  assert.match(enemyRenderer, /const visualType = t\.visualType \|\| t\.type/);
  assert.match(enemyRenderer, /a\.enemies\[visualType/);
  assert.match(enemyRenderer, /M\[t\.type\]/);
  assert.doesNotMatch(enemyRenderer, /M\[visualType\]/);
  for (const field of ["phaseHaloState", "forkState", "carryingCore", "anchorTarget"])
    assert.doesNotMatch(enemyRenderer, new RegExp(`visualType === [\\s\\S]{0,120}${field}`));
});

test("live boss collision consumes each player projectile after one damage event", () => {
  assert.match(mainSource, /consumeBossHitInPlace as consumeBossHit/);
  assert.match(mainSource, /const projectileDamage = consumeBossHit\(r\),[\s\S]{0,120}weakDamage\(projectileDamage, weakPoint\)/);
  assert.doesNotMatch(mainSource, /r\.pierce \|\| \(r\.damage = 0\)/);
});

test("every campaign level uses Wave 1's continuous plate landmark and rail scroller", () => {
  const backgroundRenderer = renderSource.slice(
    renderSource.indexOf("function ie("),
    renderSource.indexOf("function ae("),
  );
  assert.doesNotMatch(backgroundRenderer, /if \(t\.progression\?\.level > 1\)/);
  assert.doesNotMatch(backgroundRenderer, /backgroundThemePlacement/);
  assert.match(backgroundRenderer, /campaignTime =/);
  assert.match(backgroundRenderer, /campaignDistance =/);
  assert.match(backgroundRenderer, /for \(const .* of V\(campaignDistance/);
  assert.match(backgroundRenderer, /ae\(e, t, campaignDistance, campaignTime, level\)/);
});

test("read-only campaign QA can launch bounded high-level runtime previews", () => {
  assert.match(mainSource, /s === "campaign-level"/);
  assert.match(mainSource, /Math\.min\(100, Math\.max\(2, Math\.floor\(requestedLevel\) \|\| 2\)\)/);
  assert.match(mainSource, /buildLevelOneChoreographySchedule\(previewLevel\)/);
  assert.match(mainSource, /furthestLevel: previewLevel/);
  assert.match(mainSource, /params\.get\("qaArsenal"\) === "full"/);
  assert.match(mainSource, /e\.player\.upgrades = \["spread", "missile", "laser"\]/);
  assert.match(mainSource, /s !== "endless3" &&\s+s !== "campaign-level" &&\s+s !== "encounter3"/);
});
