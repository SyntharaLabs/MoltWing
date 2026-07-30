import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { advanceParticlesInPlace, createDashImpactParts } from "../js/logic.js";

const main = await readFile(new URL("../js/main.js", import.meta.url), "utf8");
const render = await readFile(new URL("../js/render.js", import.meta.url), "utf8");
const audioManifest = JSON.parse(await readFile(new URL("../assets/audio/manifest.json", import.meta.url), "utf8"));
const mastering = await readFile(new URL("../scripts/master_production_combat_audio.py", import.meta.url), "utf8");
function pcm16Stats(audio) {
  const dataOffset = audio.indexOf(Buffer.from("data"));
  assert.ok(dataOffset >= 0, "WAV must contain a PCM data chunk");
  const bytes = audio.readUInt32LE(dataOffset + 4),
    samples = [];
  for (let offset = dataOffset + 8; offset < dataOffset + 8 + bytes; offset += 2)
    samples.push(audio.readInt16LE(offset));
  const peak = Math.max(...samples.map((sample) => Math.abs(sample))),
    rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
  return { peak, rms };
}

test("guided missiles emit a bounded neutral smoke trail behind their velocity", () => {
  const update = main.slice(main.indexOf("for (const n of a.pbullets)"), main.indexOf("const hostileCount", main.indexOf("for (const n of a.pbullets)")));
  assert.match(update, /e\.movementTrails\.push\(\{/);
  assert.match(update, /kind: "missile-smoke"/);
  assert.match(update, /n\.x - \(n\.vx \/ x\) \* 15/);
  assert.match(update, /life: 0\.48/);
  assert.match(update, /diffuse: 10/);
});

test("Dash keeps electric accents and adds a stronger multilayer diffuse wake", () => {
  const dash = main.slice(main.indexOf("function emitDashTrail"), main.indexOf("function performDash"));
  assert.match(dash, /e\.reducedMotion \? 12 : 32/);
  assert.match(dash, /kind: "dash-diffuse"/);
  assert.match(dash, /diffuse: 34/);
  assert.match(dash, /kind: "dash-electric"/);
  assert.match(dash, /#ffe45b/);
  const trails = render.slice(render.indexOf('i.kind === "dash-diffuse"'), render.indexOf('i.kind === "dash-electric"'));
  assert.match(trails, /n \* 2\.4/);
  assert.match(trails, /#fffde0/);
});

test("trail renderer gives smoke and Dash diffuse distinct bounded pixel treatments", () => {
  const trails = render.slice(render.indexOf("for (const i of e.movementTrails)"), render.indexOf("e.particles.forEach", render.indexOf("for (const i of e.movementTrails)")));
  assert.match(trails, /i\.kind === "missile-smoke"/);
  assert.match(trails, /i\.kind === "dash-diffuse"/);
  assert.doesNotMatch(trails, /shadowBlur/);
  assert.match(trails, /globalCompositeOperation = "lighter"/);
});

test("Dash impact parts are bounded, finite-lived, and burst outward along the hit direction", () => {
  let seed = 0;
  const sequence = [0.1, 0.8, 0.25, 0.65, 0.4, 0.9];
  const random = () => sequence[seed++ % sequence.length];
  const parts = createDashImpactParts(
    { x: 500, y: 260, w: 48, h: 32 },
    { x: 120, y: 200 },
    { x: 760, y: 320 },
    random,
    9,
  );
  assert.equal(parts.length, 9);
  assert.deepEqual(new Set(parts.map((part) => part.part)), new Set(["plate", "rod", "gear"]));
  for (const part of parts) {
    assert.equal(part.kind, "machine-part");
    assert.ok(part.life >= 0.55 && part.life <= 1);
    assert.ok(Number.isFinite(part.angle));
    assert.ok(Number.isFinite(part.spin));
    assert.ok(part.vx * 640 + part.vy * 120 > 0, "fragment must travel outward along Dash");
  }
  const angle = parts[0].angle;
  advanceParticlesInPlace(parts, 0.1);
  assert.notEqual(parts[0].angle, angle, "machine fragment must visibly rotate");
});

test("Dash collision path emits machine damage feedback without changing Dash geometry", () => {
  const dash = main.slice(main.indexOf("function emitDashImpact"), main.indexOf("function Pa"));
  assert.match(dash, /createDashImpactParts\(/);
  assert.match(dash, /Ba\(enemy, "dash"\)/);
  assert.match(dash, /u\.playImpact\("dash-impact"\)/);
  assert.match(dash, /e\.freeze = Math\.max\(e\.freeze, 0\.035\)/);
  assert.match(dash, /e\.shake = Math\.max\(e\.shake, 3\.8\)/);
  const particles = render.slice(render.indexOf("e.particles.forEach"), render.indexOf("e.started", render.indexOf("e.particles.forEach")));
  assert.match(particles, /i\.kind === "machine-part"/);
  assert.match(particles, /i\.part === "gear"/);
  assert.match(particles, /i\.part === "plate"/);
});

test("Dash collision uses a prominent gain-limited heavy mechanical impact master", async () => {
  const record = audioManifest.effects.find((effect) => effect.id === "dash-impact");
  assert.ok(record, "dash-impact must be preloaded by the runtime audio manifest");
  assert.equal(record.src, "assets/audio/combat/dash-impact.wav");
  assert.ok(record.duration >= 0.25 && record.duration <= 0.4);
  const audio = await readFile(new URL(`../${record.src}`, import.meta.url));
  assert.ok(audio.byteLength > 10000, "Dash impact master must contain real PCM audio");
  const { peak, rms } = pcm16Stats(audio);
  assert.ok(peak >= 26000, `Dash impact peak ${peak} is too quiet`);
  assert.ok(rms >= 5200, `Dash impact RMS ${rms} lacks arcade weight`);
  assert.match(mastering, /assets\/audio\/combat\/dash-impact\.wav/);
  assert.match(mastering, /impactPlate_heavy_004\.ogg/);
  assert.match(mastering, /alimiter=limit=0\.88/);
});
