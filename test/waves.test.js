import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { enemyUsesRangedAttack, LEVEL_EVENTS } from "../js/logic.js";
import {
  GENERATED_WAVE_COUNT,
  FORMATIONS,
  ENEMY_VARIANTS,
  ITEM_TYPES,
  WEAPON_TYPES,
  BOSS_VARIANTS,
  BOSS_BASELINE,
  levelSeed,
  difficultyForLevel,
  generateLevelSchedule,
  waveEnvironmentState,
  selectTheme,
  selectBoss,
  dominantFamilyForLevel,
  createProgression,
  beginNextLevel,
  applyPowerup,
  advancePowerups,
  absorbDamage,
  splitterChildren,
  bulwarkDamage,
  predictiveAim,
  bossPattern,
  bossPatternForLevel,
  EXTRA_LIFE_EVERY,
  MAX_LIVES,
  extraLifeEarned,
  bossExposure,
  bossLungeOffset,
  bossGroundedY,
  bossMotion,
  bossProjectiles,
  bossProfile,
  bossWeakPoint,
  bossWeakPointDamage,
  bossWeakPointHit,
  bossHealthForLevel,
  advanceBossCycle,
  emptyAnnouncement,
  waveAnnouncement,
  bossAnnouncement,
  advanceAnnouncement,
  advanceAnnouncementInPlace,
  encounterPhaseReady,
  ENEMY_ROLES,
} from "../js/waves.js";
import * as waveApi from "../js/waves.js";
import {
  advanceFormationDirector,
  createFormationDirector,
  formationAttackReleases,
  formationMemberPose,
  generateFormationLevelSchedule,
  simulateFormationSchedule,
} from "../js/formations.js";
import * as formationApi from "../js/formations.js";

test("generated formation director spaces the first Level 2 packet in time", () => {
  const schedule = generateFormationLevelSchedule(2);
  const beat = schedule.waves[0];
  assert.equal(beat.at, 3);
  assert.ok(beat.entries.every((entry) => Number.isFinite(entry.at)));
  assert.ok(new Set(beat.entries.map((entry) => entry.at)).size >= 4);
  const director = createFormationDirector(schedule);
  assert.deepEqual(advanceFormationDirector(director, 2.99, { active: 0, activeThreat: 0 }), []);
  const first = advanceFormationDirector(director, 3.01, { active: 0, activeThreat: 0 });
  assert.equal(first.length, 1);
  assert.equal(first[0].wingSlot, 0);
});

test("formation members derive durable geometry and attacks from one shared plan", () => {
  const beat = generateFormationLevelSchedule(2).waves[0];
  const opening = beat.entries.filter((entry) => entry.phase === 0);
  const offsets = [0, 1.25, 3.5, 6].map((age) =>
    opening.map((entry) => {
      const pose = formationMemberPose(beat, entry, age);
      return [pose.x - formationMemberPose(beat, opening[0], age).x, pose.y - formationMemberPose(beat, opening[0], age).y];
    }),
  );
  assert.ok(offsets.every((sample) => JSON.stringify(sample) === JSON.stringify(offsets[0])));
  const mutableRuntimeMember = { ...opening[1], y: opening[1].y + 999 };
  assert.equal(
    formationMemberPose(beat, mutableRuntimeMember, 2).y,
    formationMemberPose(beat, opening[1], 2).y,
    "runtime y mutation cannot move an authored formation slot",
  );
  assert.equal(formationMemberPose(beat, opening[0], 6).state, "attached");
  assert.equal(formationMemberPose(beat, opening[0], 6.3).state, "break");
  const releases = formationAttackReleases(beat, 0, 8);
  assert.deepEqual(releases.map((release) => release.slot), beat.attackPlan.phases[0].slots);
  assert.ok(releases.every((release, index) => index === 0 || release.at > releases[index - 1].at));
  assert.deepEqual(
    releases.map((release) => {
      const entry = opening.find((candidate) => candidate.wingSlot === release.slot);
      return Number((entry.at + entry.attackDelay).toFixed(3));
    }),
    releases.map((release) => release.at),
  );
});

test("delayed formation releases preserve the authored interval", () => {
  assert.equal(typeof formationApi.formationReleaseEligibleAt, "function");
  const plan = { at: 1.85, interval: 0.42, slots: [1, 2, 0] };
  assert.equal(
    formationApi.formationReleaseEligibleAt(3, plan, { cursor: 1, lastAt: 6.1 }),
    6.52,
  );
});

test("specialist child projectiles retain formation ownership", () => {
  assert.equal(typeof formationApi.inheritFormationProjectileOwner, "function");
  assert.deepEqual(
    formationApi.inheritFormationProjectileOwner(
      { kind: "void-petal" },
      { ownerEnemyId: "3:2:0:1", wingId: "3:2:0" },
      12.5,
    ),
    { kind: "void-petal", ownerEnemyId: "3:2:0:1", wingId: "3:2:0", createdAt: 12.5 },
  );
});

test("every generated specialist has an explicit formation payload identity", () => {
  assert.equal(typeof formationApi.formationSpecialistPayload, "function");
  const specialists = [
    "arc-lancer", "bulwark", "coil-viper", "fork-hunter", "null-sower",
    "orbit-razor", "phase-halo", "rift-manta", "splitter", "warden-anchor", "x1x-leech",
  ];
  for (const type of specialists) {
    const payload = formationApi.formationSpecialistPayload(type);
    assert.ok(payload && payload !== "standard", type);
  }
});

test("later levels derive twelve complete attacks from the exact Level 1 template", () => {
  assert.equal(typeof formationApi.buildLevelOneChoreographySchedule, "function");
  const schedule = formationApi.buildLevelOneChoreographySchedule(2);
  const enemyIds = [
    "scouts", "chevron", "weave", "turretGate", "minefield", "crossfire",
    "ramPair", "trenchGate", "hunterWing", "elite", "pincer", "gauntlet",
  ];
  const reference = LEVEL_EVENTS.filter((event) => enemyIds.includes(event.id));
  assert.deepEqual(schedule.events.map(({ at, id }) => ({ time: at, id })), reference);
  assert.deepEqual(schedule.events.map((event) => event.entries.filter((e) => !e.reinforcement).length), [5, 5, 10, 6, 8, 6, 2, 8, 7, 1, 8, 10]);
  assert.equal(schedule.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)).length, 76);
  assert.deepEqual(
    schedule.events[0].entries.filter((e) => !e.reinforcement).map(({ templateX: x, templateY: y, pattern }) => ({ x, y, pattern })),
    [0, 1, 2, 3, 4].map((index) => ({ x: 1000 + index * 52, y: 170, pattern: "sine" })),
  );
  assert.deepEqual(
    schedule.events[1].entries.filter((e) => !e.reinforcement).map(({ templateX: x, templateY: y, pattern }) => ({ x, y, pattern })),
    [105, 185, 270, 355, 435].map((y, index) => ({
      x: 990 + Math.abs(index - 2) * 58,
      y,
      pattern: "sine",
    })),
  );
});

test("every later level keeps Wave 1's timing density roles and safe duration", () => {
  const reference = formationApi.buildLevelOneChoreographySchedule(2).events.map((event) => ({
    at: event.at,
    id: event.id,
    geometry: event.entries.filter((e) => !e.reinforcement).map(({ templateX: x, templateY: y, pattern, surface, delay, baseType }) => ({ x, y, pattern, surface, delay, baseType })),
  }));
  for (let level = 2; level <= 256; level++) {
    const schedule = formationApi.buildLevelOneChoreographySchedule(level);
    assert.equal(schedule.choreography, "level-one-copy", `Level ${level}`);
    assert.equal(schedule.events.length, 12, `Level ${level} attack count`);
    assert.equal(schedule.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)).length, 76, `Level ${level} enemy count`);
    assert.equal(schedule.prebossAt, 90.57, `Level ${level} recovery time`);
    assert.equal(schedule.boss.warningAt, 93.73, `Level ${level} boss warning time`);
    assert.equal(schedule.boss.bossAt, 95, `Level ${level} regular-level duration`);
    for (const entry of schedule.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement))) {
      if (["mine", "rammer", "turret"].includes(entry.baseType) || entry.surface)
        assert.equal(entry.type, entry.baseType, `Level ${level} preserves readable ${entry.baseType}`);
      assert.ok(entry.y >= 62 && entry.y <= 478, `Level ${level} safe y ${entry.y}`);
      assert.ok(entry.x >= 960, `Level ${level} stays offscreen at spawn ${entry.x}`);
    }
    assert.deepEqual(
      schedule.events.map((event) => ({
        at: event.at,
        id: event.id,
        geometry: event.entries.filter((e) => !e.reinforcement).map(({ templateX: x, templateY: y, pattern, surface, delay, baseType }) => ({ x, y, pattern, surface, delay, baseType })),
      })),
      reference,
      `Level ${level} derives from the same Wave 1 attack grammar`,
    );
  }
});

test("arbitrary wave numbers keep exact choreography, one recognizable elite, and deterministic ordinary visual rotation", () => {
  const levels = [2, 3, 257, 1000, 1_000_000];
  const visualRosters = [];
  const reference = formationApi.buildLevelOneChoreographySchedule(2).events.map((event) =>
    [event.at, event.id, event.entries.filter((e) => !e.reinforcement).map((entry) => [entry.x, entry.y, entry.pattern, entry.baseType])]);
  for (const level of levels) {
    const first = formationApi.buildLevelOneChoreographySchedule(level);
    assert.deepEqual(first, formationApi.buildLevelOneChoreographySchedule(level), `Wave ${level} is reproducible`);
    assert.equal(first.level, level);
    assert.equal(first.events.length, 12);
    assert.equal(first.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement)).length, 76);
    assert.equal(first.boss.bossAt, 95);
    assert.deepEqual(
      first.events.map((event) => [event.at, event.id, event.entries.filter((e) => !e.reinforcement).map((entry) => [entry.x, entry.y, entry.pattern, entry.baseType])]),
      reference,
    );
    for (const entry of first.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement))) {
      assert.match(entry.enemyId, new RegExp(`^${level}:`));
      assert.equal(entry.x, entry.templateX);
      assert.equal(entry.y, entry.templateY);
      assert.equal(entry.pattern, entry.templatePattern);
    }
    const entries = first.events.flatMap((event) => event.entries.filter((e) => !e.reinforcement));
    assert.equal(entries.filter((entry) => entry.baseType === "elite").length, 1);
    assert.equal(entries.find((entry) => entry.baseType === "elite")?.type, "elite");
    visualRosters.push(entries.filter((entry) => entry.baseType !== "elite").map((entry) => entry.type).join("|"));
  }
  assert.ok(new Set(visualRosters).size >= 2, "compatible ordinary enemy visuals should still rotate by wave");
});

test("every copied enemy preserves the Level 1 movement and attack role", () => {
  for (const level of [2, 3, 10, 100, 1_000]) {
    for (const event of formationApi.buildLevelOneChoreographySchedule(level).events) {
      for (const entry of event.entries) {
        assert.equal(entry.pattern, entry.templatePattern, `${entry.enemyId} movement changed`);
        if (!["mine", "ram"].includes(entry.pattern))
          assert.equal(enemyUsesRangedAttack(entry.pattern), true, `${entry.enemyId} cannot fire`);
        else assert.ok(["mine", "ram"].includes(entry.pattern), `${entry.enemyId} intentional contact role`);
      }
    }
  }
});

test("copied schedules carry no generated maneuver or firing overlays", () => {
  const forbidden = [
    "attackPattern", "attackStyle", "openingShot", "movementScale", "movementTempo",
    "maneuver", "maneuverCycle", "maneuverPhase", "maneuverDirection",
  ];
  for (let level = 2; level <= 1_000; level++) {
    for (const event of formationApi.buildLevelOneChoreographySchedule(level).events) {
      assert.equal(event.variant, "exact-level-one");
      for (const entry of event.entries)
        for (const field of forbidden) assert.equal(Object.hasOwn(entry, field), false, `${entry.enemyId}:${field}`);
    }
  }
});

test("copied timeline launches each complete Level 1 attack at the original time", () => {
  assert.equal(typeof formationApi.createCopiedTimeline, "function");
  assert.equal(typeof formationApi.advanceCopiedTimeline, "function");
  const schedule = formationApi.buildLevelOneChoreographySchedule(2),
    timeline = formationApi.createCopiedTimeline(schedule);
  assert.deepEqual(formationApi.advanceCopiedTimeline(timeline, schedule.events[0].at - 0.01), []);
  const scouts = formationApi.advanceCopiedTimeline(timeline, schedule.events[0].at + 0.01);
  assert.equal(scouts.length, 1);
  assert.equal(scouts[0].entries.filter((e) => !e.reinforcement).length, 5);
  const chevron = formationApi.advanceCopiedTimeline(timeline, schedule.events[1].at + 0.01);
  assert.equal(chevron.length, 1);
  assert.equal(chevron[0].id, "chevron");
  assert.equal(chevron[0].entries.filter((e) => !e.reinforcement).length, 5);
});

test("Level 1 authored spawn definitions remain byte-exact", async () => {
  const source = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
  const authoredSpawns = source.slice(
    source.indexOf("function H(t) {"),
    source.indexOf('function A(t, a, r = "core"'),
  );
  assert.equal(
    createHash("sha256").update(authoredSpawns).digest("hex"),
    "65590ba6ed5cfa8e6cfbaa371dea09919a5e31b62091632f66f9822f8df4a029",
  );
});

test("generated formation sweep has bounded overlap without clear gates or dead air", () => {
  for (let level = 2; level <= 256; level++) {
    const schedule = generateFormationLevelSchedule(level);
    assert.deepEqual(generateFormationLevelSchedule(level), schedule);
    for (const beat of schedule.waves) {
      const roster = new Set(beat.entries.map((entry) => entry.type));
      assert.ok(roster.size <= 2, `Level ${level} beat ${beat.index} compatible roster`);
      assert.equal(beat.requiresClear, false);
      assert.ok(beat.entries.every((entry) => entry.at >= beat.at));
      for (const entry of beat.entries) {
        assert.ok(
          Math.abs(entry.y - beat.safeLane) >= beat.safeGap,
          `Level ${level} beat ${beat.index} slot ${entry.wingSlot} preserves safe corridor`,
        );
      }
    }
    const telemetry = simulateFormationSchedule(schedule, { dt: 1 / 60, enemyLifetime: 8.5 });
    assert.equal(telemetry.dispatched, 42, `Level ${level} dispatches every authored ship`);
    assert.ok(telemetry.maxActive <= 7, `Level ${level} active cap`);
    assert.ok(telemetry.maxThreat <= 7, `Level ${level} threat cap`);
    assert.ok(telemetry.overlapSeconds > 8, `Level ${level} overlap`);
    assert.ok(telemetry.longestTargetlessGap <= 3.1, `Level ${level} dead air`);
  }
});

test("wave announcements map every generated wave to one unique local cue", () => {
  const tokens = new Set();
  for (let wave = 1; wave <= 7; wave++) {
    const a = waveAnnouncement(7, wave, "frozen-relay");
    assert.deepEqual(
      { ...a, token: 0 },
      {
        kind: "wave",
        title: `WAVE ${wave}`,
        subtitle: "LEVEL 7 · FROZEN RELAY",
        remaining: 1.55,
        duration: 1.55,
        audioId: `wave-announcer-${wave}`,
        played: false,
        token: 0,
      },
    );
    assert.ok(a.token > 0);
    tokens.add(a.token);
  }
  assert.equal(tokens.size, 7);
  for (const wave of [-1, 0, 8, Infinity, NaN, "2"])
    assert.deepEqual(
      waveAnnouncement(2, wave, "data-forge"),
      emptyAnnouncement(),
    );
});

test("boss announcements are exact mapped long non-blocking events", () => {
  const expected = [
    ["exit-warden", "EXIT WARDEN", "boss-announcer-exit-warden"],
    ["forge-regent", "FORGE REGENT", "boss-announcer-forge-regent"],
    ["fold-harvester", "FOLD HARVESTER", "boss-announcer-fold-harvester"],
    ["relay-jaw", "RELAY JAW", "boss-announcer-relay-jaw"],
    ["volt-cantor", "VOLT CANTOR", "boss-announcer-volt-cantor"],
    ["kiln-matriarch", "KILN MATRIARCH", "boss-announcer-kiln-matriarch"],
    ["briar-surgeon", "BRIAR SURGEON", "boss-announcer-briar-surgeon"],
  ];
  const tokens = new Set();
  for (const [id, name, audioId] of expected) {
    const a = bossAnnouncement(id, name, 4);
    assert.equal(a.kind, "boss");
    assert.equal(a.title, "BOSS BATTLE ⚡");
    assert.equal(a.subtitle, `${name} INCOMING`);
    assert.equal(a.audioId, audioId);
    assert.equal(a.played, false);
    assert.ok(a.duration >= 3.5 && a.remaining === a.duration);
    tokens.add(a.token);
  }
  assert.equal(tokens.size, 7);
  for (const id of ["warden", "", null, undefined])
    assert.deepEqual(bossAnnouncement(id, "NOPE", 1), emptyAnnouncement());
});

test("announcement countdown is deterministic and reset-safe", () => {
  const a = waveAnnouncement(2, 1, "data-forge"),
    held = advanceAnnouncement(a, 0);
  assert.equal(held, a);
  assert.equal(advanceAnnouncement(a, -1), a);
  const stepped = advanceAnnouncement(a, 0.55);
  assert.notEqual(stepped, a);
  assert.equal(stepped.remaining, 1);
  assert.equal(stepped.token, a.token);
  assert.deepEqual(advanceAnnouncement(stepped, 1), emptyAnnouncement());
});

test("in-place announcement stepping preserves identity without per-frame state allocation", () => {
  const a = waveAnnouncement(3, 2, "frozen-relay"),
    identity = advanceAnnouncementInPlace(a, 0.55);
  assert.equal(identity, a);
  assert.equal(a.remaining, 1);
  assert.equal(a.title, "WAVE 2");
  assert.equal(advanceAnnouncementInPlace(a, 1), a);
  assert.deepEqual(a, emptyAnnouncement());
});

test("Level 2 is authored as coordinated jet wings with a surface response pair", () => {
  const schedule = generateLevelSchedule(2);
  assert.deepEqual(
    schedule.waves.map((wave) => wave.formation),
    ["riftSweep", "phaseGate", "guardedCore", "sowerField", "lanceRelay", "forkBattery", "razorOrbit"],
  );
  for (const wave of schedule.waves) {
    assert.equal(wave.entries.length, 8);
    assert.equal(wave.entries.filter((entry) => entry.role === "anchor").length <= 1, true);
    assert.deepEqual(wave.entries.map((entry) => entry.phase), [0, 0, 0, 0, 0, 1, 1, 1]);
    assert.equal(wave.phaseCount, 2);
    assert.equal(wave.encounterMode, "fighter-wing");
    assert.equal(wave.maxConcurrent, 6);
    const openingWing = wave.entries.slice(0, 5);
    assert.ok(openingWing.slice(1).every((entry) => entry.threatCost === 1));
    assert.ok(openingWing.every((entry) => entry.launchEdge === null));
    assert.equal(new Set(openingWing.map((entry) => entry.attackDelay)).size, 5);
    assert.deepEqual(openingWing.slice(0, 4).map((entry) => entry.attackDelay), [0.55, 0.79, 1.03, 1.27]);
    assert.ok(Math.max(...openingWing.map((entry) => entry.attackDelay)) - Math.min(...openingWing.map((entry) => entry.attackDelay)) <= 1);
    const openingX = openingWing.map((entry) => 1000 + entry.entryOffset * 72);
    assert.ok(openingX[1] - openingX[0] >= 100);
    for (let index = 2; index < openingWing.length; index++) {
      const gap = openingX[index] - openingX[index - 1];
      assert.ok(gap >= 50 && gap <= 58, `${wave.formation} escort gap ${gap}`);
    }
    const escortLanes = openingWing
      .slice(1)
      .map((entry) => entry.y)
      .sort((a, b) => a - b);
    assert.ok(escortLanes[1] - escortLanes[0] >= 80);
    assert.ok(escortLanes[2] - escortLanes[1] >= 80);
    assert.ok(escortLanes[3] - escortLanes[2] >= 80);
    const launchers = wave.entries.filter((entry) => entry.launchEdge);
    assert.deepEqual(launchers.map((entry) => entry.launchEdge).sort(), ["ceiling", "ceiling", "floor"]);
    assert.ok(launchers.every((entry) => entry.phase === 1 && entry.role !== "anchor"));
    for (const entry of wave.entries)
      assert.ok(
        entry.role === ENEMY_ROLES[entry.type] ||
          (ENEMY_ROLES[entry.type] === "anchor" && entry.role === "pressure"),
      );
  }
  const tankScenario = schedule.waves[2];
  assert.ok(tankScenario.entries.some((entry) => entry.type === "bulwark" && ["floor", "ceiling"].includes(entry.anchorEdge)));
  assert.equal(tankScenario.entries.slice(1, 4).every((entry) => entry.threatCost === 1), true);
});

test("encounter phase gates preserve readable overlap and require a full wave clear", () => {
  const wave = generateLevelSchedule(2).waves[0];
  assert.equal(encounterPhaseReady(wave, 0, { active: 1, hostileProjectiles: 0, allVisible: true, elapsed: 20 }), false);
  assert.equal(encounterPhaseReady(wave, 0, { active: 0, hostileProjectiles: 0, allVisible: true, elapsed: 3 }), true);
  assert.equal(encounterPhaseReady(wave, 1, { active: 4, activeThreat: 4, hostileProjectiles: 0, allVisible: true, elapsed: 3 }), false);
  assert.equal(encounterPhaseReady(wave, 1, { active: 3, activeThreat: 3, hostileProjectiles: 0, allVisible: true, elapsed: 3 }), true);
  assert.equal(encounterPhaseReady(wave, 2, { active: 1, hostileProjectiles: 0, allVisible: true, elapsed: 20 }), false);
  assert.equal(encounterPhaseReady(wave, 2, { active: 0, hostileProjectiles: 1, allVisible: true, elapsed: 20 }), false);
  assert.equal(encounterPhaseReady(wave, 2, { active: 0, hostileProjectiles: 0, allVisible: true, elapsed: 20 }), true);
});

test("generated campaigns sustain a Level 1-sized coordinated pressure arc", () => {
  for (let level = 2; level <= 128; level++) {
    const schedule = generateLevelSchedule(level);
    assert.equal(schedule.waves.length, 7, `Level ${level} encounter count`);
    assert.ok(schedule.duration >= 98 && schedule.duration <= 104, `Level ${level} duration`);
    assert.ok(schedule.boss.warningAt >= 90 && schedule.boss.warningAt <= 95, `Level ${level} boss timing`);
    const total = schedule.waves.reduce((sum, wave) => sum + wave.entries.length, 0);
    assert.ok(total >= 52 && total <= 58, `Level ${level} enemy count ${total}`);
    for (const wave of schedule.waves) {
      const phases = [0, 1].map((phase) => wave.entries.filter((entry) => entry.phase === phase));
      assert.ok(phases.every((group) => group.length >= 3), `Level ${level} ${wave.formation} grouped phases`);
      assert.ok(wave.maxConcurrent >= 6, `Level ${level} ${wave.formation} overlap cap`);
      assert.ok(wave.threatBudget >= 7, `Level ${level} ${wave.formation} threat budget`);
      for (const [phase, group] of phases.entries()) {
        assert.ok(group.every((entry) => entry.wingId === `${level}:${wave.index}:${phase}`));
        assert.deepEqual(group.map((entry) => entry.wingSlot), group.map((_, index) => index));
        assert.ok(group.every((entry) => Number.isFinite(entry.wingOffsetX) && Number.isFinite(entry.wingOffsetY)));
      }
    }
  }
});

test("reinforcements join surviving opening ships under bounded budgets", () => {
  const wave = generateLevelSchedule(2).waves[0];
  const response = wave.entries.filter((entry) => entry.phase === 1);
  assert.equal(response.length, 3);
  assert.equal(
    encounterPhaseReady(wave, 1, {
      active: 3,
      activeThreat: 3,
      hostileProjectiles: 7,
      allVisible: true,
      elapsed: 2.1,
    }),
    true,
  );
});

test("contextual budgets allow a coordinated seven-ship fighter row", () => {
  const row = generateLevelSchedule(3).waves[4];
  assert.equal(row.encounterMode, "fighter-row");
  assert.equal(row.entries.length, 7);
  assert.equal(row.maxConcurrent, 7);
  assert.equal(row.threatBudget, 7);
  assert.equal(row.phaseCount, 2);
  assert.deepEqual(row.entries.map((entry) => entry.phase), [0, 0, 0, 0, 1, 1, 1]);
  assert.ok(row.entries.every((entry) => entry.threatCost === 1));
  const responseLanes = row.entries
    .filter((entry) => entry.phase === 1)
    .map((entry) => entry.y)
    .sort((a, b) => a - b);
  assert.equal(new Set(responseLanes).size, 3);
  assert.ok(responseLanes.every((lane) => lane !== row.safeLane));
  assert.ok(responseLanes[1] - responseLanes[0] >= 80);
  assert.ok(responseLanes[2] - responseLanes[1] >= 80);
  assert.ok(responseLanes[2] - responseLanes[0] >= 300);
  assert.equal(new Set(row.entries.slice(0, 4).map((entry) => entry.attackDelay)).size, 4);
  assert.equal(
    encounterPhaseReady(row, 0, {
      active: 0,
      activeThreat: 0,
      hostileProjectiles: 0,
      allVisible: true,
      elapsed: 3,
    }),
    true,
  );
  assert.equal(
    encounterPhaseReady(row, 1, {
      active: 4,
      activeThreat: 4,
      hostileProjectiles: 0,
      allVisible: true,
      elapsed: 3,
    }),
    true,
  );
});

test("fighter-row responses stay widely separated from the protected lane across generated levels", () => {
  for (let level = 3; level <= 256; level += 1) {
    const row = generateLevelSchedule(level).waves[4];
    const responseLanes = row.entries
      .filter((entry) => entry.phase === 1)
      .map((entry) => entry.y)
      .sort((a, b) => a - b);
    const context = `Level ${level} ${row.formation}`;
    assert.equal(new Set(responseLanes).size, 3, `${context} distinct response lanes`);
    assert.ok(responseLanes[1] - responseLanes[0] >= 96, `${context} upper response gap`);
    assert.ok(responseLanes[2] - responseLanes[1] >= 96, `${context} lower response gap`);
    assert.ok(responseLanes[2] - responseLanes[0] >= 220, `${context} response span`);
    assert.ok(
      responseLanes.every((lane) => Math.abs(lane - row.safeLane) > row.safeGap / 2),
      `${context} protected lane clearance`,
    );
  }
});

test("every Level 3+ encounter uses varied procedural attack wings instead of solo tactical phases", () => {
  const lightTypes = new Set(["dart", "interceptor", "orb", "skimmer", "weaver"]);
  const stylesSeen = new Set();
  const geometryByOpeningSize = new Map([[4, new Map()], [5, new Map()]]);
  for (let level = 3; level <= 128; level++) {
    const schedule = generateLevelSchedule(level);
    const levelStyles = new Set();
    let surfaceEncounters = 0;
    for (const wave of schedule.waves) {
      assert.ok(wave.entries.length === 7 || wave.entries.length === 8);
      assert.equal(wave.phaseCount, 2);
      assert.equal(wave.threatBudget, 7);
      assert.equal(wave.dominantFamily, wave.entries[0].type);
      assert.equal(wave.objective.target, wave.entries[0].type);

      const phases = [
        wave.entries.filter((entry) => entry.phase === 0),
        wave.entries.filter((entry) => entry.phase === 1),
      ];
      assert.equal(phases[0].length + phases[1].length, wave.entries.length);
      assert.ok(phases.every((group) => group.length >= 2));
      assert.ok(phases.every((group) => group.reduce((sum, entry) => sum + entry.threatCost, 0) <= wave.threatBudget));
      assert.ok(wave.entries.filter((entry) => entry.role === "anchor").length <= 1);
      assert.ok(wave.entries.every((entry) => [0, 1].includes(entry.reentryPasses ?? 0)));

      if (wave.encounterMode === "fighter-row") {
        assert.deepEqual(phases.map((group) => group.length), [4, 3]);
        assert.equal(wave.maxConcurrent, 7);
        assert.ok(wave.entries.every((entry) => lightTypes.has(entry.type)));
        assert.ok(wave.entries.every((entry) => (entry.reentryPasses ?? 0) === 0));
        continue;
      }

      assert.equal(wave.encounterMode, "procedural-wing", `Level ${level} ${wave.formation}`);
      assert.equal(wave.maxConcurrent, 6);
      assert.ok(["chevron", "paired-weave", "pincer"].includes(wave.wingStyle));
      assert.ok(!lightTypes.has(wave.entries[0].type), `Level ${level} ${wave.formation} needs a specialist lead`);
      assert.ok(wave.entries.slice(1).every((entry) => lightTypes.has(entry.type)));
      assert.ok(wave.entries.slice(1).every((entry) => entry.threatCost === 1));
      assert.ok(phases[0].length === 4 || phases[0].length === 5);
      stylesSeen.add(wave.wingStyle);
      levelStyles.add(wave.wingStyle);

      for (const group of phases) {
        const delays = group.map((entry) => entry.attackDelay);
        assert.equal(new Set(delays).size, group.length);
        assert.ok(Math.max(...delays) - Math.min(...delays) <= 0.9);
        const offsets = group.map((entry) => entry.entryOffset);
        assert.equal(new Set(offsets).size, group.length);
      }

      const expectedReentryMask = wave.entries.map((entry, index) =>
        wave.wingStyle === "paired-weave" && entry.phase === 0 && index > 0 ? 1 : 0,
      );
      assert.deepEqual(wave.entries.map((entry) => entry.reentryPasses ?? 0), expectedReentryMask);

      const geometry = phases.map((group) => group.map((entry) => entry.y).join(",")).join("|");
      const byStyle = geometryByOpeningSize.get(phases[0].length);
      if (!byStyle.has(wave.wingStyle)) byStyle.set(wave.wingStyle, geometry);

      const launchers = wave.entries.filter((entry) => entry.launchEdge);
      if (launchers.length) {
        surfaceEncounters++;
        assert.deepEqual(launchers.map((entry) => entry.launchEdge).sort(), ["ceiling", "floor"]);
        assert.ok(launchers.every((entry) => entry.phase === 1));
      }
    }
    assert.ok(levelStyles.size >= 2, `Level ${level} needs procedural formation variation`);
    assert.ok(surfaceEncounters >= 1, `Level ${level} needs a floor/ceiling attack variation`);
    if (level === 3) {
      const lance = schedule.waves[3];
      assert.equal(lance.formation, "lanceRelay");
      assert.equal(lance.entries[0].type, "arc-lancer");
      assert.equal(lance.objective.target, "arc-lancer");
      assert.deepEqual([0, 1].map((phase) => lance.entries.filter((entry) => entry.phase === phase).length), [4, 4]);
      assert.deepEqual(lance.entries.filter((entry) => entry.launchEdge).map((entry) => entry.launchEdge).sort(), ["ceiling", "floor"]);
    }
  }
  assert.deepEqual([...stylesSeen].sort(), ["chevron", "paired-weave", "pincer"]);
  for (const [openingSize, signatures] of geometryByOpeningSize) {
    assert.equal(signatures.size, 3, `all styles represented for ${openingSize}-ship openings`);
    assert.equal(new Set(signatures.values()).size, 3, `styles need distinct ${openingSize}-ship geometry`);
  }
});

test("every generated objective is achievable by enemies actually present in its encounter", () => {
  for (let level = 2; level <= 128; level++)
    for (const wave of generateLevelSchedule(level).waves) {
      const available = wave.entries.filter((entry) => entry.type === wave.objective.target).length;
      assert.ok(available >= wave.objective.goal, `Level ${level} ${wave.formation}: ${available} < ${wave.objective.goal}`);
    }
});

test("generated escorts use real firing patterns and every encounter has active pressure", () => {
  const genericShooters = new Set([
    "dart",
    "interceptor",
    "splitter",
    "bulwark",
    "weaver",
    "orb",
    "skimmer",
  ]);
  const activeNative = new Set([
    "rift-manta",
    "arc-lancer",
    "null-sower",
    "x1x-leech",
    "phase-halo",
    "coil-viper",
    "fork-hunter",
    "orbit-razor",
  ]);
  for (let level = 2; level <= 18; level++) {
    for (const wave of generateLevelSchedule(level).waves) {
      assert.ok(
        wave.entries.some(
          (entry) =>
            enemyUsesRangedAttack(entry.pattern) || activeNative.has(entry.type),
        ),
        `Level ${level} ${wave.formation} has no active threat`,
      );
      for (const entry of wave.entries) {
        if (entry.type === "orb") assert.equal(entry.pattern, "aim");
        if (entry.type === "skimmer") assert.equal(entry.pattern, "skim");
        if (genericShooters.has(entry.type))
          assert.equal(
            enemyUsesRangedAttack(entry.pattern),
            true,
            `${entry.type} must use a live firing pattern`,
          );
        assert.ok(
          ["family-native", "single-release", "paired-crossfire"].includes(
            entry.attackStyle,
          ),
        );
      }
    }
  }
});

test("later levels tighten coordinated timing and overlap without unbounded enemy dumps", () => {
  const early = generateLevelSchedule(2),
    mid = generateLevelSchedule(6),
    late = generateLevelSchedule(12);
  assert.deepEqual(early.waves.map((wave) => wave.maxConcurrent), Array(7).fill(6));
  assert.deepEqual(mid.waves.map((wave) => wave.maxConcurrent), [6, 6, 6, 6, 7, 6, 6]);
  assert.deepEqual(late.waves.map((wave) => wave.maxConcurrent), [6, 6, 6, 6, 7, 6, 6]);
  for (const schedule of [early, mid, late])
    for (const wave of schedule.waves) {
      assert.ok(wave.entries.length >= 7 && wave.entries.length <= 8);
      for (let phase = 0; phase < wave.phaseCount; phase++) {
        const delays = wave.entries.filter((entry) => entry.phase === phase).map((entry) => entry.attackDelay);
        assert.equal(new Set(delays).size, delays.length);
      }
    }
  assert.ok(late.waves[0].entries[1].attackDelay < early.waves[0].entries[1].attackDelay);
});

test("generated schedules are deterministic, varied, safe, bounded seven-wave plus boss plans", () => {
  assert.equal(GENERATED_WAVE_COUNT, 7);
  assert.equal(Object.keys(FORMATIONS).length, 19);
  const a = generateLevelSchedule(2),
    b = generateLevelSchedule(2),
    c = generateLevelSchedule(3);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.waves.length, 7);
  assert.deepEqual(a.waves.map((wave) => wave.environment), Array(7).fill("data-forge"));
  assert.deepEqual(c.waves.map((wave) => wave.environment), Array(7).fill("void-archive"));
  assert.ok(a.boss);
  assert.equal(a.seed, levelSeed(2));
  assert.notEqual(a.seed, levelSeed(3));
  for (const wave of a.waves) {
    assert.ok(wave.safeLane >= 72 && wave.safeLane <= 468);
    assert.ok(wave.safeGap >= 54);
    assert.ok(wave.maxThreats <= 12);
    assert.ok(wave.entries.length <= 12);
    assert.ok(
      wave.item === null || ITEM_TYPES.includes(wave.item) || WEAPON_TYPES.includes(wave.item),
    );
    for (const e of wave.entries) {
      assert.ok(e.y >= 62 && e.y <= 478);
      assert.ok(e.entryOffset >= 0 && e.entryOffset <= 8);
    }
  }
});

test("generated schedules do not place the laser pickup before Level 5", () => {
  for (let level = 2; level < 5; level++)
    assert.equal(generateLevelSchedule(level).waves.some((wave) => wave.item === "lance"), false);
  assert.equal(generateLevelSchedule(5).waves[2].item, "lance");
});

test("new enemy families debut progressively and recur through the generated campaign", () => {
  const families = ["phase-halo", "coil-viper", "fork-hunter", "orbit-razor"];
  for (const family of families) {
    const variant = ENEMY_VARIANTS[family];
    assert.ok(variant, family);
    assert.ok(variant.render[0] > variant.hitbox[0]);
    assert.ok(variant.render[1] > variant.hitbox[1]);
    assert.ok(variant.hp >= 4 && variant.score >= 500);
  }
  const introductions = new Map([
    [2, "phase-halo"],
    [3, "coil-viper"],
    [4, "fork-hunter"],
    [5, "orbit-razor"],
  ]);
  for (const [level, family] of introductions) {
    const roster = new Set(generateLevelSchedule(level).waves.flatMap((wave) => wave.entries.map((entry) => entry.type)));
    assert.ok(roster.has(family), `Level ${level} must introduce ${family}`);
  }
  for (let start = 6; start <= 18; start += 4) {
    const roster = new Set();
    for (let level = start; level < start + 4; level++)
      for (const wave of generateLevelSchedule(level).waves)
        for (const entry of wave.entries) roster.add(entry.type);
    for (const family of families) assert.ok(roster.has(family), `Levels ${start}-${start + 3}: ${family}`);
  }
});

test("generated stages hold each authored world without rapid wave swaps", () => {
  const expectedWorlds = [
    "data-forge",
    "void-archive",
    "frozen-relay",
    "ion-citadel",
    "ember-foundry",
    "overgrown-array",
    "frozen-relay",
    "ion-citadel",
    "ember-foundry",
    "overgrown-array",
    "frozen-relay",
  ];
  for (let level = 2; level <= 12; level++) {
    const schedule = generateLevelSchedule(level);
    const expected = expectedWorlds[level - 2];
    assert.equal(schedule.theme, expected);
    assert.deepEqual(schedule.waves.map((wave) => wave.environment), Array(7).fill(expected));
    const first = waveEnvironmentState(schedule, 1, 8, 8);
    assert.deepEqual(first, {
      previous: schedule.waves[0].environment,
      current: schedule.waves[0].environment,
      mix: 1,
    });
    assert.deepEqual(waveEnvironmentState(schedule, 2, 12, 10), {
      previous: expected,
      current: expected,
      mix: 1,
    });
  }
});

test("progression distributes one curved combat-pressure budget while preserving Wave 1 dwell density", () => {
  const d1 = difficultyForLevel(1),
    d2 = difficultyForLevel(2),
    d5 = difficultyForLevel(5),
    d7 = difficultyForLevel(7),
    d10 = difficultyForLevel(10);
  assert.equal(d1.budget, 1);
  assert.equal(d1.pressure, 1);
  assert.equal(d1.move, 0.8);
  assert.equal(d1.cooldown, 1 / (0.75 * waveApi.ENEMY_PROJECTILE_VOLUME));
  assert.ok(d2.budget > d1.budget);
  assert.ok(d2.move > d1.move);
  assert.ok(d2.cooldown > d1.cooldown, "wave 2 deliberately fires slower than wave 1 for breathing room");
  assert.ok(d2.projectile > d1.projectile);
  assert.equal(d5.hpBonus, 0);
  assert.equal(d5.densityBonus, 0);
  assert.equal(d7.hpBonus, 0);
  assert.equal(d10.densityBonus, 0);
  let previous = d1;
  for (let level = 2; level <= 100; level++) {
    const current = difficultyForLevel(level);
    assert.ok(current.move > previous.move);
    assert.ok(current.budget > previous.budget);
    if (level > 2) assert.ok(current.cooldown < previous.cooldown, `wave ${level} fires faster than ${level - 1}`);
    assert.ok(current.projectile > previous.projectile);
    assert.ok(current.enemyHp > previous.enemyHp);
    assert.ok(current.bossHp > previous.bossHp);
    previous = current;
  }
});
test("difficulty scaling is finite and capped at required boundaries", () => {
  for (const level of [
    1,
    2,
    5,
    10,
    25,
    Number.MAX_SAFE_INTEGER,
    Infinity,
    -20,
  ]) {
    const d = difficultyForLevel(level);
    for (const value of Object.values(d)) assert.ok(Number.isFinite(value));
    assert.ok(
      d.move <= 1.6 &&
        d.cooldown >= 0.8 && d.cooldown <= 2.5 &&
        d.projectile <= 1.6 &&
        d.bossHp <= 2.1 &&
        d.bossFireRate <= 1.1 &&
        d.hpBonus === 0 &&
        d.densityBonus === 0,
    );
  }
  assert.deepEqual(difficultyForLevel(1), {
    budget: 1,
    pressure: 1,
    move: 0.8,
    fireRate: 0.75 * waveApi.ENEMY_PROJECTILE_VOLUME,
    cooldown: 1 / (0.75 * waveApi.ENEMY_PROJECTILE_VOLUME),
    projectile: 0.75,
    enemyHp: 0.75,
    hpBonus: 0,
    bossFireRate: 0.75 * waveApi.ENEMY_PROJECTILE_VOLUME,
    bossHp: 0.75,
    densityBonus: 0,
    earlyRelief: 0,
  });
  assert.ok(difficultyForLevel(11).pressure > difficultyForLevel(10).pressure);
  assert.deepEqual(difficultyForLevel(101), difficultyForLevel(100));
  assert.deepEqual(difficultyForLevel(Number.MAX_SAFE_INTEGER), difficultyForLevel(100));
});

test("themes expand through distinct full-stage worlds while generated bosses rotate", () => {
  assert.deepEqual(
    Array.from({ length: 10 }, (_, index) => selectTheme(index + 2)),
    ["data-forge","void-archive","frozen-relay","ion-citadel","ember-foundry","overgrown-array","frozen-relay","ion-citadel","ember-foundry","overgrown-array"],
  );
  const expectedBosses = [
    "forge-regent",
    "fold-harvester",
    "relay-jaw",
    "volt-cantor",
    "kiln-matriarch",
    "briar-surgeon",
  ];
  assert.deepEqual(
    Array.from({ length: 12 }, (_, index) => selectBoss(index + 2)),
    [...expectedBosses, ...expectedBosses],
  );
  assert.deepEqual(Object.keys(BOSS_VARIANTS), expectedBosses);
  assert.equal(new Set(Object.values(BOSS_VARIANTS).map((boss) => boss.silhouette)).size, 6);
  assert.equal(new Set(Object.values(BOSS_VARIANTS).map((boss) => boss.movement)).size, 6);
  assert.equal(
    new Set(Object.values(BOSS_VARIANTS).map((boss) => boss.attacks.join("|"))).size,
    6,
  );
  for (const boss of Object.values(BOSS_VARIANTS)) {
    assert.equal(boss.attacks.length, 3);
    assert.equal(boss.emitter.length, 2);
    assert.ok(boss.baseHp >= 760 && boss.baseHp <= 780);
  }
});

test("progression carryover, cleanup and next-level input are idempotent", () => {
  const run = createProgression();
  Object.assign(run, {
    level: 1,
    phase: "clear",
    bossesDefeated: 1,
    score: 31000,
    best: 42000,
    maxChain: 17,
  });
  const player = {
    hp: 2,
    maxHp: 5,
    lives: 2,
    shards: 8,
    upgrades: ["spread"],
    shieldCell: true,
    overdrive: 3,
  };
  const lists = {
    enemies: [1],
    pbullets: [1],
    ebullets: [1],
    hazards: [1],
    pickups: [1],
    particles: [1],
  };
  assert.equal(beginNextLevel(run, player, lists), true);
  assert.equal(beginNextLevel(run, player, lists), false);
  assert.equal(run.level, 2);
  assert.equal(run.phase, "intro");
  assert.equal(run.wave, 0);
  assert.equal(player.hp, 4);
  assert.equal(player.lives, 2);
  assert.deepEqual(player.upgrades, ["spread"]);
  assert.equal(player.shieldCell, true);
  assert.equal(player.overdrive, 0);
  for (const list of Object.values(lists)) assert.equal(list.length, 0);
});

test("temporary powerups are capped, deterministic, and damage semantics are exact", () => {
  const p = { shieldCell: false, shieldHits: 0, overdrive: 0 };
  applyPowerup(p, "shield-cell");
  applyPowerup(p, "shield-cell");
  assert.equal(p.shieldHits, 3);
  assert.equal(absorbDamage(p), true);
  assert.equal(absorbDamage(p), true);
  assert.equal(absorbDamage(p), true);
  assert.equal(absorbDamage(p), false);
  assert.equal(p.shieldHits, 0);
  assert.equal(p.shieldCell, false);
  applyPowerup(p, "overdrive");
  advancePowerups(p, 7.99);
  assert.ok(p.overdrive > 0);
  advancePowerups(p, 0.01);
  assert.equal(p.overdrive, 0);
});

test("Relay Jaw motion has three bounded phase poses and a committed lunge",()=>{const motions=[1,2,3].map(phase=>bossMotion("relay-jaw",phase,.68,260));for(const motion of motions){assert.equal(motion.movement,"segmented-lunge");assert.ok(Number.isFinite(motion.x)&&Number.isFinite(motion.y));assert.ok(motion.x>=600&&motion.x<=830);assert.ok(motion.y>=120&&motion.y<=420)}assert.equal(new Set(motions.map(motion=>`${motion.x.toFixed(2)}:${motion.y.toFixed(2)}`)).size,3);assert.ok(motions[2].x<motions[0].x-140)});

test("Forge Regent is a grounded wide piston walker",()=>{const forge=BOSS_VARIANTS["forge-regent"];assert.equal(forge.silhouette,"industrial-forge-walker");assert.equal(forge.movement,"piston-march");assert.equal(forge.renderWidth,340);assert.deepEqual(forge.hitbox,[220,185]);for(const phase of[1,2,3])for(const age of[0,.4,1.1,2.8]){const motion=bossMotion("forge-regent",phase,age,260);assert.ok(motion.x>=560&&motion.x<=840);assert.ok(motion.y>=330&&motion.y<=345)}});

test("Wave 1 defines one boss lifecycle grammar and every later boss varies bounded fundamentals",()=>{
  assert.equal(BOSS_BASELINE.id,"exit-warden");
  assert.deepEqual(BOSS_BASELINE.lifecycle,["entry","telegraph","release","recovery","phase-transition","defeat"]);
  const ids=["exit-warden",...Object.keys(BOSS_VARIANTS)],signatures=new Set;
  for(const id of ids){
    const profile=bossProfile(id);
    assert.equal(profile.baseline,"exit-warden");
    assert.ok(["grounded","hovering"].includes(profile.mount),id);
    assert.equal(profile.phases.length,3,id);
    for(const phase of profile.phases){
      assert.ok(phase.telegraph>=.38&&phase.telegraph<=.75,id);
      assert.ok(phase.cooldown>=1.15&&phase.cooldown<=2.5,id);
      assert.ok(phase.count>=4&&phase.count<=18,id);
      assert.ok(phase.safeGap>=58,id);
    }
    signatures.add(profile.phases.map(p=>`${p.geometry}:${p.count}:${p.telegraph}:${p.cooldown}`).join("|"));
  }
  assert.equal(signatures.size,ids.length);
});

test("generated bosses consume their own phase telegraph and recovery variables",()=>{
  for(const id of Object.keys(BOSS_VARIANTS))for(const phase of [1,2,3]){
    const timing=bossPattern(id,phase,270);
    let state=advanceBossCycle({shot:0,charge:0},id,phase,1/60,true);
    assert.equal(state.began,true,`${id}:${phase}`);
    assert.equal(state.charge,timing.telegraph,`${id}:${phase}`);
    state=advanceBossCycle(state,id,phase,timing.telegraph,true);
    assert.equal(state.release,true,`${id}:${phase}`);
    assert.equal(state.count,timing.count,`${id}:${phase}`);
    assert.equal(state.shot,timing.cooldown,`${id}:${phase}`);
  }
});

test("grounded bosses keep their feet planted while their bodies travel horizontally",()=>{
  for(const id of ["forge-regent","kiln-matriarch"]){
    assert.equal(bossProfile(id).mount,"grounded");
    for(const phase of [1,2,3]){
      const samples=[0,.4,1.1,2.8,4.6].map(age=>bossMotion(id,phase,age,260));
      assert.ok(Math.max(...samples.map(p=>p.y))-Math.min(...samples.map(p=>p.y))<=4,id);
      const drawn=bossProfile(id).renderWidth*555/714,pad={"forge-regent":53/555,"kiln-matriarch":112/555}[id];
      for(const pose of samples){const feet=pose.y+drawn/2-pad*drawn;
        assert.ok(Math.abs(feet-444)<=4,`${id} feet at ${feet.toFixed(1)} are not on the 444 floor seam`)}
      assert.ok(Math.max(...samples.map(p=>p.x))-Math.min(...samples.map(p=>p.x))>=18,id);
    }
  }
  for(const id of ["fold-harvester","relay-jaw","volt-cantor","briar-surgeon"])
    assert.equal(bossProfile(id).mount,"hovering");
});

test("grounded boss weak points remain inside the player's direct/spread firing corridor",()=>{
  for(const id of ["forge-regent","kiln-matriarch"])for(const phase of [1,2,3]){
    const motion=bossMotion(id,phase,1.25,270);
    const point=bossWeakPoint(id,phase,1.25,{...motion,renderWidth:bossProfile(id).renderWidth});
    assert.ok(point.y<=390,`${id}:${phase} weak point at ${point.y}`);
  }
});

test("advertised fan attacks actually release from one emitter into a forward fan",()=>{
  for(const id of ["forge-regent","fold-harvester"]){
    const boss={id,x:790,y:270,emitter:BOSS_VARIANTS[id].emitter,attackEpoch:2};
    const shots=bossProjectiles(id,2,1,boss,270);
    assert.equal(bossPattern(id,2,270).geometry,"fan");
    assert.ok(shots.length>=7,id);
    assert.equal(new Set(shots.map(shot=>shot.x)).size,1,id);
    assert.equal(new Set(shots.map(shot=>shot.y)).size,1,id);
    assert.ok(shots.every(shot=>shot.vx<0),id);
    assert.ok(Math.min(...shots.map(shot=>shot.vy))<0,id);
    assert.ok(Math.max(...shots.map(shot=>shot.vy))>0,id);
  }
  const mines=bossProjectiles("kiln-matriarch",2,0,{x:790,y:340,emitter:[-158,28]},270);
  assert.equal(mines.length,6);
  assert.ok(mines.every(shot=>shot.kind==="boss-cinder"&&shot.gravity>0&&shot.settleY>shot.y&&shot.armAfter>0&&shot.life>shot.armAfter));
  const mineSpeeds=mines.map(shot=>Math.abs(shot.vx));
  assert.ok(Math.max(...mineSpeeds)-Math.min(...mineSpeeds)>=50,"cinder mines bunch into one landing blob");
});

test("every boss has a visible front-accessible optional weak point with bounded bonus damage",()=>{
  for(const id of ["exit-warden",...Object.keys(BOSS_VARIANTS)]){
    const profile=bossProfile(id);
    assert.equal(profile.weakPoint.alwaysAccessible,true,id);
    assert.ok(profile.weakPoint.offset[0]>=-.42&&profile.weakPoint.offset[0]<=.08,id);
    assert.ok(Math.abs(profile.weakPoint.offset[1])<=.3,id);
    assert.ok(profile.weakPoint.radius>=14&&profile.weakPoint.radius<=24,id);
    assert.ok(profile.weakPoint.multiplier>=1.5&&profile.weakPoint.multiplier<=2,id);
    for(const phase of [1,2,3]){
      const motion=bossMotion(id,phase,1.25,270),point=bossWeakPoint(id,phase,1.25,{x:790,y:motion.y,renderWidth:profile.renderWidth,w:profile.hitbox[0],h:profile.hitbox[1]});
      for(const key of ["x","y","radius","multiplier"])assert.ok(Number.isFinite(point[key]),`${id}:${key}`);
      assert.ok(point.x<=802,id);
      const boss={x:790,y:point.y,w:profile.hitbox[0],h:profile.hitbox[1]};
      assert.equal(bossWeakPointHit({x:point.x,y:point.y,r:4},boss,point),true,id);
      const stripOnlyX=Math.min(boss.x+boss.w/2-8,point.x+point.radius+12);
      assert.equal(bossWeakPointHit({x:stripOnlyX,y:point.y,r:4},boss,point),false,`${id} weak point became a horizontal strip`);
    }
    assert.equal(bossWeakPointDamage(10,profile.weakPoint),10*profile.weakPoint.multiplier,id);
  }
});

test("all generated bosses follow distinct bounded motion trajectories",()=>{const signatures=new Set;for(const [id,variant] of Object.entries(BOSS_VARIANTS)){const samples=[.25,1.1,2.4].flatMap(age=>[1,2,3].map(phase=>bossMotion(id,phase,age,260)));for(const motion of samples){assert.equal(motion.movement,variant.movement);assert.ok(motion.x>=550&&motion.x<=870,id);assert.ok(motion.y>=110&&motion.y<=(variant.mount==="grounded"?450:430),id)}signatures.add(samples.map(m=>`${Math.round(m.x)},${Math.round(m.y)}`).join("|"))}assert.equal(signatures.size,Object.keys(BOSS_VARIANTS).length)});

test("cinder mines cannot damage before arming and expire cleanly",()=>{
  const canDamage=waveApi.hostileProjectileCanDamage;
  assert.equal(typeof canDamage,"function");
  const mine={kind:"boss-cinder",armed:false,age:.5,life:4.2,dead:false};
  assert.equal(canDamage(mine),false);
  Object.assign(mine,{armed:true,age:.8});
  assert.equal(canDamage(mine),true);
  mine.age=4.2;
  assert.equal(canDamage(mine),false);
  assert.equal(canDamage({kind:"ordinary",dead:false}),true);
});

test("a shot aligned with an inset weak point traverses body armor but only scores at the marker",()=>{
  const approach=waveApi.bossWeakPointApproach;
  assert.equal(typeof approach,"function");
  const point={x:780,y:300,radius:20};
  const aligned={x:690,y:300,vx:600,vy:0,r:4};
  assert.equal(bossWeakPointHit(aligned,{x:790,y:300,w:220,h:185},point),false);
  assert.equal(approach(aligned,point),true);
  assert.equal(approach({...aligned,y:326},point),false);
  assert.equal(bossWeakPointHit({...aligned,x:758},null,point),true);
});

test("Forge Regent furnace grids emit unique readable lanes",()=>{const boss={id:"forge-regent",x:790,y:390,emitter:BOSS_VARIANTS["forge-regent"].emitter,attackEpoch:3},plan=bossProjectiles("forge-regent",3,1.25,boss,270),lanes=plan.map(bullet=>bullet.y);assert.equal(new Set(lanes).size,lanes.length);assert.ok(plan.length<=7);assert.ok(plan.length*2<=18)});

test("Volt Cantor phase two keeps overlapping arc forks below the readability cap",()=>{const boss={id:"volt-cantor",x:780,y:270,emitter:BOSS_VARIANTS["volt-cantor"].emitter,attackEpoch:2},plan=bossProjectiles("volt-cantor",2,1.25,boss,240);assert.equal(plan.length,8);assert.ok(plan.length*2<=18);const ys=plan.map(bullet=>bullet.y);const originY=boss.y+boss.emitter[1];assert.ok(Math.abs(Math.min(...ys)+Math.max(...ys)-originY*2)<.001)});

test("Kiln Matriarch phase three keeps overlapping crucible sweeps below the readability cap",()=>{const boss={id:"kiln-matriarch",x:780,y:390,emitter:BOSS_VARIANTS["kiln-matriarch"].emitter,attackEpoch:3},plan=bossProjectiles("kiln-matriarch",3,1.25,boss,240);assert.equal(plan.length,9);assert.ok(plan.length*2<=18);const velocities=plan.map(bullet=>bullet.vy);assert.ok(Math.abs(Math.min(...velocities)+Math.max(...velocities))<.001)});

test("aimed boss attacks retain boss-specific projectile colors",()=>{const makeBoss=id=>({id,x:780,y:270,emitter:BOSS_VARIANTS[id].emitter,attackEpoch:1});assert.ok(bossProjectiles("relay-jaw",1,1,makeBoss("relay-jaw"),240).every(bullet=>bullet.color==="#8cecff"));assert.ok(bossProjectiles("kiln-matriarch",1,1,makeBoss("kiln-matriarch"),240).every(bullet=>bullet.color==="#ff9a4a"));assert.ok(bossProjectiles("briar-surgeon",2,1,makeBoss("briar-surgeon"),240).every(bullet=>bullet.color==="#d56ac8"))});

test("generated boss projectile plans are explicit bounded and boss-owned",()=>{const signatures=new Set;for(const [id,variant] of Object.entries(BOSS_VARIANTS)){for(const phase of [1,2,3]){const boss={id,x:780,y:270,emitter:variant.emitter,attackEpoch:phase},plan=bossProjectiles(id,phase,1.25,boss,240),pattern=bossPattern(id,phase,240);assert.ok(plan.length>0,id);assert.ok(plan.length<=pattern.count,id);for(const bullet of plan){assert.equal(bullet.ownerBossId,id);assert.equal(bullet.attackEpoch,phase);for(const key of ["x","y","vx","vy","r"])assert.ok(Number.isFinite(bullet[key]),`${id}:${phase}:${key}`);assert.equal(typeof bullet.color,"string")}signatures.add(`${id}:${phase}:${plan.length}:${plan.map(b=>`${Math.round(b.vx)},${Math.round(b.vy)}`).join("|")}`)}}assert.equal(signatures.size,18)});

test("enemy and boss behavior contracts remain readable and cap-safe", () => {
  assert.deepEqual(Object.keys(ENEMY_VARIANTS), [
    "interceptor",
    "splitter",
    "bulwark",
    "weaver",
    "rift-manta",
    "arc-lancer",
    "null-sower",
    "warden-anchor",
    "x1x-leech",
    "phase-halo",
    "coil-viper",
    "fork-hunter",
    "orbit-razor",
  ]);
  const children = splitterChildren({ x: 700, y: 270, split: false }, 0, 12);
  assert.equal(children.length, 2);
  assert.equal(
    splitterChildren({ x: 700, y: 270, split: true }, 0, 12).length,
    0,
  );
  assert.equal(
    splitterChildren({ x: 700, y: 270, split: false }, 11, 12).length,
    0,
  );
  assert.equal(splitterChildren({ x: 700, y: 270, split: false }, 2, 4).length, 2);
  assert.equal(splitterChildren({ x: 700, y: 270, split: false }, 3, 4).length, 0);
  assert.equal(bulwarkDamage(4, true), 1);
  assert.equal(bulwarkDamage(4, false), 4);
  const aim = predictiveAim(
    { x: 800, y: 200 },
    { x: 100, y: 260, vx: 0, vy: 9999 },
    200,
  );
  assert.ok(Number.isFinite(aim.x) && aim.y >= 30 && aim.y <= 510);
  const bossSignatures = new Set();
  for (const id of Object.keys(BOSS_VARIANTS))
    for (const phase of [1, 2, 3]) {
      const p = bossPattern(id, phase, 270);
      assert.equal(p.attack, BOSS_VARIANTS[id].attacks[phase - 1]);
      assert.ok(p.count <= 18);
      assert.ok(p.telegraph >= 0.38);
      assert.ok(p.safeGap >= 58);
      assert.ok(p.speed >= 135 && p.speed <= 340);
      assert.ok(["lanes", "fan", "radial", "aimed", "cross", "mines"].includes(p.geometry));
      bossSignatures.add(`${p.attack}:${p.geometry}:${p.count}:${p.speed}`);
    }
  assert.equal(bossSignatures.size, 18);
});

test("25-level deterministic soak keeps all generated contracts finite and capped", () => {
  for (let level = 2; level <= 26; level++) {
    const s = generateLevelSchedule(level);
    assert.equal(s.waves.length, 7);
    assert.ok(s.duration >= 98 && s.duration <= 104);
    assert.ok(s.boss.warningAt >= 90 && s.boss.warningAt <= 95);
    assert.ok(s.waves.reduce((n, w) => n + w.entries.length, 0) <= 60);
    assert.ok(s.waves.every((w) => w.maxThreats <= 12));
  }
});

test("level two opens with genuinely new silhouettes and coordinated escort formations", () => {
  const levelTwo = generateLevelSchedule(2);
  assert.deepEqual(levelTwo.waves.map((wave) => wave.formation), [
    "riftSweep",
    "phaseGate",
    "guardedCore",
    "sowerField",
    "lanceRelay",
    "forkBattery",
    "razorOrbit",
  ]);
  assert.deepEqual(levelTwo.waves.map((wave) => wave.dominantFamily), [
    "rift-manta",
    "phase-halo",
    "bulwark",
    "null-sower",
    "arc-lancer",
    "fork-hunter",
    "orbit-razor",
  ]);
  const roster = new Set(levelTwo.waves.flatMap((wave) => wave.entries.map((entry) => entry.type)));
  for (const type of ["rift-manta", "arc-lancer", "null-sower", "phase-halo", "bulwark"])
    assert.ok(roster.has(type), type);
  assert.equal(roster.has("splitter"), false);
  for (const escort of ["dart", "interceptor", "skimmer", "weaver"])
    assert.equal(roster.has(escort), true, escort);
});

test("physical correction schedules bounded distinct authored encounter formations", () => {
  for (let level = 2; level <= 25; level++) {
    const a = generateLevelSchedule(level),
      b = generateLevelSchedule(level);
    assert.deepEqual(a, b);
    for (let i = 1; i < a.waves.length; i++)
      assert.notEqual(a.waves[i].formation, a.waves[i - 1].formation);
    for (const w of a.waves) {
      assert.ok(w.maximumInterval >= 7.5 && w.maximumInterval <= 8.4);
      assert.ok(w.entries.length >= 7 && w.entries.length <= 8);
      if (w.encounterMode === "fighter-row") {
        assert.equal(w.phaseCount, 2);
        assert.equal(w.maxConcurrent, 7);
        assert.equal(w.threatBudget, 7);
      } else {
        assert.equal(w.phaseCount, 2);
        assert.equal(w.maxConcurrent, 6);
        assert.equal(w.threatBudget, 7);
      }
    }
  }
  assert.ok(
    generateLevelSchedule(2).waves.some((w) =>
      w.entries.some((e) => e.type === "rift-manta"),
    ),
  );
  assert.ok(
    generateLevelSchedule(3).waves.some((w) =>
      w.entries.some((e) => e.type === "arc-lancer"),
    ),
  );
  for (const type of ["rift-manta", "arc-lancer", "null-sower"]) {
    const q = ENEMY_VARIANTS[type];
    assert.ok(q.hitbox[0] < q.render[0] && q.hitbox[1] < q.render[1]);
    assert.ok(q.emitter[0] < 0 && Math.abs(q.emitter[0]) < q.render[0] / 2);
  }
});
test("adjacent levels rotate lead families while each level and three-level window stay broad", () => {
  for (let level = 2; level <= 25; level++) {
    const s = generateLevelSchedule(level);
    if (level === 2)
      assert.equal(new Set(s.waves.map((wave) => wave.dominantFamily)).size, 7);
    else {
      assert.ok(s.waves.every((wave) => wave.dominantFamily === wave.entries[0].type));
      assert.ok(new Set(s.waves.map((wave) => wave.dominantFamily)).size >= 3);
    }
    if (level < 25)
      assert.notEqual(
        dominantFamilyForLevel(level),
        dominantFamilyForLevel(level + 1),
      );
  }
  for (let level = 2; level <= 23; level++) {
    const schedules = [0, 1, 2].map((n) => generateLevelSchedule(level + n)),
      types = new Set(
        schedules.flatMap((s) =>
          s.waves.flatMap((w) => w.entries.map((e) => e.type)),
        ),
      ),
      formations = new Set(
        schedules.flatMap((s) => s.waves.map((w) => w.formation)),
      );
    assert.ok(types.size >= 4, `types ${level}`);
    assert.ok(formations.size >= 6, `formations ${level}`);
  }
});
test("generated entries carry explicit varied behavior and attack metadata", () => {
  for (let level = 2; level <= 20; level++) {
    const schedule = generateLevelSchedule(level);
    const styles = new Set(
      schedule.waves.flatMap((w) => w.entries.map((e) => e.behavior)),
    );
    if (level >= 4)
      assert.ok(styles.size >= 4, `level ${level}: ${[...styles]}`);
    assert.ok(
      new Set(schedule.waves.map((wave) => wave.dominantBehavior)).size >= 3,
      `level ${level} needs varied dominant wing behavior`,
    );
    for (const entry of schedule.waves.flatMap((w) => w.entries)) {
      assert.equal(typeof entry.behavior, "string");
      assert.equal(typeof entry.attackStyle, "string");
    }
  }
  for (let level = 2; level <= 18; level++) {
    const styles = new Set(
      [0, 1, 2].flatMap((n) =>
        generateLevelSchedule(level + n).waves.flatMap((w) =>
          w.entries.map((e) => e.behavior),
        ),
      ),
    );
    assert.ok(styles.size >= 7, `window ${level}: ${styles.size}`);
  }
});
test("generated schedules expose short explicit non-stacking breathers", () => {
  for (let level = 2; level <= 20; level++) {
    const schedule = generateLevelSchedule(level);
    assert.equal(schedule.breathers.length, 1);
    for (const b of schedule.breathers) {
      assert.equal(b.afterWave, 4);
      assert.ok(b.duration >= 1.2 && b.duration <= 1.6);
      assert.equal(b.explicit, true);
      assert.equal(b.stackWarnings, false);
    }
    assert.ok(Math.max(...schedule.waves.map((w) => w.readableGapMax)) <= 4.5);
  }
});

test("boss effective pressure rises smoothly while raw HP compensates for each unique pattern",()=>{
  const bosses=["exit-warden",...Object.keys(BOSS_VARIANTS)];
  assert.equal(BOSS_BASELINE.baseHp,720);
  assert.equal(bossHealthForLevel("exit-warden",1),540);
  let previous=0;
  for(let level=1;level<=100;level++){
    const id=level===1?"exit-warden":selectBoss(level),
      hp=bossHealthForLevel(id,level),
      weak=bossProfile(id).weakPoint.multiplier,
      effective=hp/weak*waveApi.bossAttackPressureForLevel(id,level);
    assert.ok(hp>=250&&hp<=1800,`${id} level ${level} HP ${hp}`);
    assert.ok(effective>previous,`${id} level ${level} effective pressure`);
    previous=effective;
    for(const bossId of bosses){
      const candidate=bossHealthForLevel(bossId,level);
      assert.ok(candidate>=250&&candidate<=1800,`${bossId} level ${level}`);
    }
  }
  for(const id of bosses) assert.equal(bossHealthForLevel(id,128),bossHealthForLevel(id,100),`${id} cap`);
});

test("corrected weak points stay on stable front-facing cores",()=>{
  assert.deepEqual(BOSS_VARIANTS["kiln-matriarch"].weakPoint.offset,[-.12,0]);
  assert.deepEqual(BOSS_VARIANTS["briar-surgeon"].weakPoint.offset,[-.02,.05]);
  assert.deepEqual(BOSS_VARIANTS["fold-harvester"].weakPoint.offset,[-.06,0]);
});

test("Briar Surgeon visibly hovers above the floor throughout every phase",()=>{
  assert.equal(BOSS_VARIANTS["briar-surgeon"].mount,"hovering");
  for(let phase=1;phase<=3;phase++)for(let step=0;step<=2400;step++){
    const pose=bossMotion("briar-surgeon",phase,step/60,270);
    assert.ok(pose.y<=325,`phase ${phase} sinks to ${pose.y}`);
  }
});

test("boss weak point opens a punish window instead of being a constant damage sponge", () => {
  const boss = { x: 790, y: 270 },
    guarded = bossWeakPoint("exit-warden", 1, 0, { ...boss, charge: 0.4 }),
    open = bossWeakPoint("exit-warden", 1, 0, boss),
    exposed = bossWeakPoint("exit-warden", 1, 0, { ...boss, recovery: 0.5 });
  assert.equal(bossExposure({ charge: 0.4 }), "guarded");
  assert.equal(bossExposure({}), "open");
  assert.equal(bossExposure({ recovery: 0.5 }), "exposed");
  assert.equal(bossExposure({ charge: 0.4, recovery: 0.5 }), "guarded", "winding up beats recovering");

  assert.equal(guarded.multiplier, 1, "a boss bracing for its volley grants no bonus damage");
  assert.ok(exposed.multiplier > open.multiplier && open.multiplier > guarded.multiplier,
    "punishing the recovery beats chipping away at it");
  assert.ok(exposed.radius > open.radius && open.radius > guarded.radius,
    "the window is a bigger target, not just a bigger number");
  assert.ok(bossWeakPointDamage(10, exposed) > bossWeakPointDamage(10, open) * 1.3,
    "the punish window is worth committing to");
  assert.equal(guarded.color !== open.color, true, "the guarded state reads differently on screen");
  for (const point of [guarded, open, exposed]) {
    assert.equal(point.alwaysAccessible, true, "the weak point is never fully unreachable");
    assert.equal(point.x, guarded.x, "exposure never moves the weak point");
    assert.equal(point.y, guarded.y);
  }
  for (const id of Object.keys(BOSS_VARIANTS)) {
    const hot = bossWeakPoint(id, 2, 1, { ...boss, recovery: 0.5 });
    assert.ok(hot.multiplier > bossWeakPoint(id, 2, 1, boss).multiplier, `${id} punish window`);
    assert.ok(bossWeakPointDamage(10, hot) <= 30, `${id} stays inside the damage clamp`);
  }
});

test("bosses scale their volley speed on the same curve as every other enemy", () => {
  const speedFactor = (level) => difficultyForLevel(level).projectile / 0.75;
  for (const id of ["exit-warden", ...Object.keys(BOSS_VARIANTS)])
    for (const phase of [1, 2, 3]) {
      const base = bossPattern(id, phase, 270);
      assert.ok(Math.abs(bossPatternForLevel(id, phase, 270, 1).speed - base.speed) < 1e-9,
        `${id} phase ${phase} is unchanged at Wave 1`);
      for (const level of [2, 10, 100])
        assert.ok(
          Math.abs(bossPatternForLevel(id, phase, 270, level).speed - base.speed * speedFactor(level)) < 1e-9,
          `${id} phase ${phase} tracks the shared projectile curve at Wave ${level}`,
        );
    }
  assert.ok(bossPatternForLevel("relay-jaw", 1, 270, 100).speed
    > bossPatternForLevel("relay-jaw", 1, 270, 2).speed * 1.35, "late bosses hit meaningfully faster");

  const fast = bossProjectiles("forge-regent", 1, 0, { x: 780, y: 270, emitter: [-140, 0] }, 270, 100),
    slow = bossProjectiles("forge-regent", 1, 0, { x: 780, y: 270, emitter: [-140, 0] }, 270, 2);
  assert.ok(fast.length > 0 && fast.length === slow.length, "scaling changes speed, not readability");
  assert.ok(Math.max(...fast.map((b) => Math.hypot(b.vx, b.vy)))
    > Math.max(...slow.map((b) => Math.hypot(b.vx, b.vy))), "Wave 100 volleys actually travel faster");

  let previous = 0;
  for (const level of [2, 5, 10, 25, 50, 100]) {
    const health = bossHealthForLevel(selectBoss(level), level);
    assert.ok(health >= 250 && health <= 1800, `Wave ${level} boss HP stays arcade-sized`);
    previous = health;
  }
  assert.ok(previous > bossHealthForLevel(selectBoss(2), 2), "boss durability climbs with the campaign");
});

test("the boss runtime drives the punish window", async () => {
  const main = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(main, /a\.recovery = Math\.max\(0, \(a\.recovery \|\| 0\) - t\)/, "recovery decays each frame");
  assert.match(main, /a\.recovery = BOSS_RECOVERY_WINDOW;/, "a released volley opens the window");
  assert.match(main, /\(a\.recovery = 0\),/, "a phase break re-arms the boss");
  assert.match(main, /bossShots\(a\.id, a\.phase, a\.age, a, e\.player\.y, e\.progression\.level\)/,
    "boss volleys know their level");
});

test("the campaign hands out an extra ship every third wave up to a sane cap", () => {
  assert.equal(EXTRA_LIFE_EVERY, 3);
  assert.equal(MAX_LIVES, 5);
  assert.equal(extraLifeEarned(1, 3), false, "wave 1 is the start, not a reward");
  assert.equal(extraLifeEarned(4, 3), true, "clearing wave 3 earns a ship");
  assert.equal(extraLifeEarned(7, 4), true);
  assert.equal(extraLifeEarned(5, 3), false, "only every third wave");
  assert.equal(extraLifeEarned(10, 5), false, "the cap holds");

  const run = createProgression(), player = { hp: 4, maxHp: 6, lives: 3, upgrades: [] };
  let lives = [];
  for (let wave = 1; wave <= 12; wave++) {
    run.phase = "clear";
    run.nextAccepted = false;
    beginNextLevel(run, player, {});
    lives.push(player.lives);
  }
  assert.deepEqual(lives, [3, 3, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5], "grants at wave 3 and 6, then caps");
  assert.ok(player.lives <= MAX_LIVES);
});


test("every boss commits a telegraphed lunge toward the player without reaching them", () => {
  for (const id of ["exit-warden", ...Object.keys(BOSS_VARIANTS)]) {
    const trace = [];
    for (let age = 0; age < 24; age += 0.05) trace.push(bossLungeOffset(id, 1, age));
    assert.ok(Math.max(...trace) >= 140, `${id} never commits forward`);
    assert.ok(Math.min(...trace) < -8, `${id} has no pull-back tell before the lunge`);
    assert.ok(Math.min(...trace) > -60, `${id} pulls back too far to read`);
    for (const phase of [1, 2, 3]) {
      let nearest = Infinity;
      for (let age = 0; age < 24; age += 0.05) nearest = Math.min(nearest, bossMotion(id, phase, age, 270).x);
      assert.ok(nearest > 420, `${id} phase ${phase} lunges into the player's space (${nearest.toFixed(0)})`);
    }
  }
  const early = bossLungeOffset("relay-jaw", 1, 0.9), late = bossLungeOffset("relay-jaw", 3, 0.9);
  assert.ok(late >= early, "later phases lunge at least as hard");
});
