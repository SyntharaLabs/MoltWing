import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createMoltWingServer } from "../server.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

test("local server redirects the game shell into token-inert playtest mode", async (t) => {
  const server = createMoltWingServer({ rootDir: root });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  t.after(() => new Promise((resolveClose) => server.close(resolveClose)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const rootResponse = await fetch(`${base}/`, { redirect: "manual" });
  assert.equal(rootResponse.status, 302);
  assert.equal(rootResponse.headers.get("location"), "/?perfectCoreTest=1");

  const previewResponse = await fetch(`${base}/?preview=campaign-level&qaLevel=5`, { redirect: "manual" });
  assert.equal(previewResponse.status, 302);
  assert.equal(
    previewResponse.headers.get("location"),
    "/?preview=campaign-level&qaLevel=5&perfectCoreTest=1",
  );

  const playtestResponse = await fetch(`${base}/?perfectCoreTest=1`, { redirect: "manual" });
  assert.equal(playtestResponse.status, 200);
  assert.match(await playtestResponse.text(), /<button id="launch"/);
});
