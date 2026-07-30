import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LEVEL_EVENTS } from "../js/logic.js";
import {
  advanceCopiedTimeline,
  buildLevelOneChoreographySchedule,
  createCopiedTimeline,
} from "../js/formations.js";
import {
  BOSS_VARIANTS,
  ENEMY_PROJECTILE_VOLUME,
  bossHealthForLevel,
  difficultyForLevel,
  selectBoss,
} from "../js/waves.js";

const HOSTILE_IDS = [
  "scouts", "chevron", "weave", "turretGate", "minefield", "crossfire",
  "ramPair", "trenchGate", "hunterWing", "elite", "pincer", "gauntlet",
];
const VARIATION_FIELDS = [
  "attackPattern", "attackStyle", "openingShot", "movementScale", "movementTempo",
  "maneuver", "maneuverCycle", "maneuverPhase", "maneuverDirection",
];

function grammar(schedule) {
  return schedule.events.map((event) => ({
    at: event.at,
    id: event.id,
    entries: event.entries.filter((entry) => !entry.reinforcement).map((entry) => ({
      baseType: entry.baseType,
      x: entry.x,
      y: entry.y,
      pattern: entry.pattern,
      surface: entry.surface ?? null,
      delay: entry.delay ?? null,
    })),
  }));
}

test("Level 1's complete authored encounter grammar remains the immutable campaign template", () => {
  const hostileEvents = LEVEL_EVENTS.filter((event) => HOSTILE_IDS.includes(event.id));
  assert.equal(LEVEL_EVENTS.length, 21);
  assert.equal(hostileEvents.length, 12);
  assert.deepEqual(hostileEvents.map((event) => event.time), [
    2.53, 6.97, 11.4, 16.47, 26.6, 36.1, 41.8, 51.3, 57, 62.7, 76, 81.07,
  ]);
  const reference = buildLevelOneChoreographySchedule(2);
  assert.equal(reference.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)).length, 76);
  assert.equal(reference.prebossAt, 90.57);
  assert.equal(reference.boss.warningAt, 93.73);
  assert.equal(reference.boss.bossAt, 95);
});

test("every later level uses exact Level 1 placement movement attack and pacing grammar", () => {
  const reference = grammar(buildLevelOneChoreographySchedule(2));
  for (let level = 2; level <= 256; level++) {
    const schedule = buildLevelOneChoreographySchedule(level);
    assert.deepEqual(grammar(schedule), reference, `Level ${level} grammar drifted`);
    assert.deepEqual(
      schedule.sideEvents,
      LEVEL_EVENTS.filter((event) =>
        !HOSTILE_IDS.includes(event.id)
        && !["preboss", "bossWarning", "boss"].includes(event.id))
        .map((event) => ({ at: event.time, id: event.id, sideEvent: true })),
      `Level ${level} recovery and callout beats drifted`,
    );
    for (const event of schedule.events) {
      assert.equal(event.variant, "exact-level-one", `${level}:${event.id}`);
      for (const entry of event.entries.filter((candidate) => !candidate.reinforcement)) {
        assert.equal(entry.x, entry.templateX, `${entry.enemyId} x drift`);
        assert.equal(entry.y, entry.templateY, `${entry.enemyId} y drift`);
        assert.equal(entry.pattern, entry.templatePattern, `${entry.enemyId} pattern drift`);
        for (const field of VARIATION_FIELDS)
          assert.equal(Object.hasOwn(entry, field), false, `${entry.enemyId} carries ${field}`);
      }
    }
  }
});

test("fixed 60 Hz copied timeline releases every hostile recovery and callout beat within one step", () => {
  const schedule = buildLevelOneChoreographySchedule(2),
    timeline = createCopiedTimeline(schedule),
    released = [];
  for (let step = 0; step <= Math.ceil(schedule.prebossAt * 60); step++)
    for (const event of advanceCopiedTimeline(timeline, step / 60))
      released.push({ id: event.id, expected: event.at, actual: step / 60 });
  assert.equal(released.length, schedule.events.length + schedule.sideEvents.length);
  for (const event of released) {
    assert.ok(event.actual >= event.expected);
    assert.ok(event.actual - event.expected <= 1 / 60 + Number.EPSILON, `${event.id} release drift`);
  }
});

test("difficulty uses one bounded threat budget while preserving the accepted Level 1 axes", () => {
  const first = difficultyForLevel(1);
  assert.equal(first.budget, 1);
  assert.equal(first.pressure, 1);
  assert.equal(first.move, 0.8);
  assert.equal(first.fireRate, 0.75 * ENEMY_PROJECTILE_VOLUME);
  assert.equal(first.cooldown, 1 / (0.75 * ENEMY_PROJECTILE_VOLUME));
  assert.equal(first.projectile, 0.75);
  assert.equal(first.enemyHp, 0.75);
  assert.equal(first.bossHp, 0.75);
  assert.equal(first.bossFireRate, 0.75 * ENEMY_PROJECTILE_VOLUME);
  assert.equal(first.hpBonus, 0);
  assert.equal(first.densityBonus, 0);
  let previous = difficultyForLevel(1);
  for (let level = 2; level <= 100; level++) {
    const current = difficultyForLevel(level);
    assert.ok(current.move > previous.move && current.move <= 1.25, `move ${level}`);
    assert.ok(current.budget > previous.budget, `budget ${level}`);
    assert.ok(current.cooldown >= 0.8 && current.cooldown <= 2.5, `cooldown ${level}`);
    if (level > 2) assert.ok(current.cooldown < previous.cooldown, `cooldown ${level}`);
    assert.ok(current.projectile > previous.projectile && current.projectile <= 1.2, `projectile ${level}`);
    assert.ok(current.enemyHp > previous.enemyHp && current.enemyHp <= 2.5, `enemy hp ${level}`);
    assert.equal(current.hpBonus, 0, `hp ${level}`);
    assert.ok(current.bossHp > previous.bossHp && current.bossHp <= 2.1, `boss ${level}`);
    assert.ok(current.bossFireRate > previous.bossFireRate && current.bossFireRate <= 1.05, `boss cadence ${level}`);
    previous = current;
  }
  assert.deepEqual(difficultyForLevel(256), difficultyForLevel(100));
  assert.equal(bossHealthForLevel("exit-warden", 1), 540);
});

test("campaign uses every authored boss once before boss rotation repeats", () => {
  const firstCycle = ["exit-warden", ...Array.from({ length: 6 }, (_, i) => selectBoss(i + 2))];
  assert.equal(Object.keys(BOSS_VARIANTS).length, 6);
  assert.equal(new Set(firstCycle).size, 7);
  assert.equal(selectBoss(8), selectBoss(2));
});

test("runtime applies scalar difficulty to Level 1 and does not reintroduce copied-wave variation", async () => {
  const source = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
  const spawn = source.slice(source.indexOf("function f("), source.indexOf("function spawnIncomingEnemy"));
  assert.match(spawn, /difficultyForSpawn|fa\(e\.progression\?\.level \|\| 1\)/);
  assert.match(spawn, /moveFactor:[^\n]*difficulty/);
  assert.match(spawn, /cooldownFactor:[^\n]*difficulty/);
  assert.match(spawn, /projectileFactor:[^\n]*difficulty/);

  const copied = source.slice(
    source.indexOf('if (a.schedule.choreography === "level-one-copy")'),
    source.indexOf("if (a.breatherRemaining > 0)"),
  );
  for (const field of ["attackPattern", "attackStyle", "openingShot", "movementScale", "movementTempo", "maneuver"])
    assert.doesNotMatch(copied, new RegExp(`entry\\.${field}`), field);

  assert.match(source, /copiedBaseType: entry\.baseType/);
  assert.match(source, /const baseHp = Ei\(entry\.baseType, Ae\[entry\.baseType\]\[2\]\),[\s\S]{0,120}copiedHp = enemyHealthForLevel\(baseHp, a\.level, entry\.healthPhase\)/);
  assert.match(source, /anchor\.type === "warden-anchor" && !anchor\.copiedLevelOne/);
  assert.match(source, /n\.type === "bulwark" && !n\.copiedLevelOne/);
  assert.match(source, /o\.type === "bulwark" && !o\.copiedLevelOne/);
  assert.match(source, /t\.type === "splitter" && !t\.copiedLevelOne/);
});
