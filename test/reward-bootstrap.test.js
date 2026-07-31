import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  bootstrapRewardIntegration,
  localRegularRewardsEnabled,
} from "../js/reward-bootstrap.js";

const indexHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");

function root(
  search,
  origin = "https://preview.example",
  liveRewards = false,
  productionOrigin = "https://moltwing.vercel.app",
) {
  return {
    location: { search, origin },
    __MOLTWING_RUNTIME__: {
      liveRewards,
      localRegularRewards: true,
      productionOrigin,
    },
  };
}

test("static runtime capability binds production origin to the current approved host", () => {
  assert.match(indexHtml, /productionOrigin:\s*window\.location\.origin/);
  assert.doesNotMatch(indexHtml, /productionOrigin:\s*["']https:\/\/moltwing\.vercel\.app["']/);
});

test("explicit private-network mode mounts only the regular reward controller", async () => {
  for (const origin of [
    "http://127.0.0.1:4193",
    "http://localhost:4193",
    "http://192.168.1.74:4193",
  ]) {
    const imports = [];
    const runtime = root("?regularRewards=1", origin, true);
    assert.equal(localRegularRewardsEnabled(runtime), true);
    const result = await bootstrapRewardIntegration(runtime, async (path) => {
      imports.push(path);
      if (path === "./reward.js") return {
        mountRewardUI: () => { imports.push("mount-regular-reward"); return "regular-mounted"; },
      };
      throw new Error(`Unexpected local regular-reward import: ${path}`);
    });
    assert.deepEqual(result, { reward: "regular-mounted", bonus: null });
    assert.deepEqual(imports, ["./reward.js", "mount-regular-reward"]);
  }
});

test("local regular rewards require the explicit private-network flag", () => {
  assert.equal(localRegularRewardsEnabled(root("", "http://127.0.0.1:4193", true)), false);
  assert.equal(localRegularRewardsEnabled(root("?regularRewards=1", "https://preview.example", true)), false);
  assert.equal(localRegularRewardsEnabled(root("?regularRewards=1", "http://8.8.8.8:4193", true)), false);
});

test("preview and production-without-capability origins stay completely token inert", async () => {
  for (const runtime of [
    root("?perfectCoreTest=1", "https://preview.example", false),
    root("", "https://moltwing-git-preview.vercel.app", true),
    root("", "http://127.0.0.1:4174", true),
    root("", "https://moltwing.vercel.app", false),
  ]) {
    const imports = [];
    const result = await bootstrapRewardIntegration(runtime, async (path) => {
      imports.push(path);
      throw new Error(`Unexpected inert-origin import: ${path}`);
    });
    assert.deepEqual(result, { reward: null, bonus: null });
    assert.deepEqual(imports, []);
  }
});

test("MoltLab production mounts the existing regular reward and Continue controllers", async () => {
  const imports = [];
  const modules = {
    "./reward.js": {
      mountRewardUI: () => { imports.push("mount-regular-reward"); return "regular-mounted"; },
    },
    "./continue.js": {
      mountContinueUI: () => { imports.push("mount-continue"); return "continue-mounted"; },
    },
  };
  const origin = "https://moltlab.vercel.app";
  const runtime = root("", origin, true, origin);
  const result = await bootstrapRewardIntegration(runtime, async (path) => {
    imports.push(path);
    if (!modules[path]) throw new Error(`Unexpected MoltLab production import: ${path}`);
    return modules[path];
  });
  assert.deepEqual(imports, [
    "./reward.js",
    "mount-regular-reward",
    "./continue.js",
    "mount-continue",
  ]);
  assert.deepEqual(result, { reward: "regular-mounted", bonus: null });
});

test("production retains the existing regular reward and Continue controllers", async () => {
  const imports = [];
  const modules = {
    "./reward.js": {
      mountRewardUI: () => { imports.push("mount-regular-reward"); return "regular-mounted"; },
    },
    "./continue.js": {
      mountContinueUI: () => { imports.push("mount-continue"); return "continue-mounted"; },
    },
  };
  const runtime = root("", "https://moltwing.vercel.app", true);
  const result = await bootstrapRewardIntegration(runtime, async (path) => {
    imports.push(path);
    if (!modules[path]) throw new Error(`Unexpected production import: ${path}`);
    return modules[path];
  });
  assert.deepEqual(imports, [
    "./reward.js",
    "mount-regular-reward",
    "./continue.js",
    "mount-continue",
  ]);
  assert.deepEqual(result, { reward: "regular-mounted", bonus: null });
});
