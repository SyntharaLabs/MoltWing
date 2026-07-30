import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchWithWallet } from "../js/wallet.js";
import { RewardController } from "../js/reward.js";

function element() {
  const listeners = new Map();
  return {
    hidden: false,
    disabled: false,
    textContent: "",
    title: "",
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, listener) {
      const entries = listeners.get(type) || [];
      entries.push(listener);
      listeners.set(type, entries);
    },
    click() {
      for (const listener of listeners.get("click") || []) listener({ type: "click", target: this });
    },
  };
}

function rewardHarness({ pending, reconcileResult, confirmDismiss = () => false }) {
  const dismissPending = element();
  dismissPending.hidden = true;
  const elements = new Map([
    ["#reward-enable", element()],
    ["#wallet-reward-state", element()],
    ["#level-reward", element()],
    ["#reward-preview", element()],
    ["#reward-result", element()],
    ["#reward-claim", element()],
    ["#reward-bench", element()],
    ["#next-level", element()],
    ["#restart", element()],
    ["#reward-dismiss-pending", dismissPending],
  ]);
  const values = new Map([["moltwing-pending-reward-v1", JSON.stringify(pending)]]);
  const state = {
    connected: true,
    kind: "x1",
    address: pending.address,
    network: "X1 Mainnet",
    runAddress: "",
  };
  const calls = { reconcile: 0, start: 0 };
  const controller = new RewardController({
    doc: { querySelector: (selector) => elements.get(selector) || null },
    root: {
      localStorage: {
        getItem: (key) => values.get(key) || null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
      },
      addEventListener() {},
      confirm: confirmDismiss,
    },
    wallet: {
      getState: () => ({ ...state }),
      getProvider: () => ({ publicKey: { toBuffer: () => new Uint8Array(32) } }),
      pinRunAddress: () => { state.runAddress ||= state.address; return state.runAddress; },
      open() {},
    },
    makeClient: () => ({
      async reconcile(signature) {
        calls.reconcile += 1;
        assert.equal(signature, pending.signature);
        return reconcileResult;
      },
      async startSession() {
        calls.start += 1;
        return { ok: true, outcome: "confirmed", message: "Session ready", sig: null };
      },
    }),
  });
  return { controller, calls, values, elements };
}

test("merged desktop Launch surfaces the exact reward-session failure", async () => {
  const blocked = [];
  const rewards = {
    isReady: () => false,
    enable: async () => ({ ok: false, outcome: "retryable", message: "Prior reward transaction needs attention" }),
  };
  const launched = await launchWithWallet({
    wallet: { getState: () => ({ connected: true }) },
    rewards,
    onLaunch: async () => assert.fail("blocked Launch must not start gameplay"),
    onBlocked: (message) => blocked.push(message),
  });
  assert.equal(launched, false);
  assert.equal(blocked.at(-1), "Prior reward transaction needs attention");
});

test("merged build loads one canonical wallet module identity", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const main = fs.readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(main, /from "\.\/wallet\.js\?v=desktop-launch-v2"/);
  assert.doesNotMatch(html, /<script[^>]+src="js\/wallet\.js\?/);
});

test("merged build exposes explicit unresolved-record recovery", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<button id="reward-dismiss-pending"[^>]*hidden[^>]*>DISMISS UNRESOLVED LOCAL RECORD<\/button>/);
});

test("merged recovery requires confirmation and never submits a replacement", async () => {
  const pending = {
    version: 1,
    kind: "claim",
    signature: "unresolved-prior-claim",
    address: "CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7",
    level: 1,
  };
  let approved = false;
  const uncertain = {
    ok: false,
    outcome: "uncertain",
    message: "Transaction was not found in X1 history",
    sig: pending.signature,
  };
  const harness = rewardHarness({ pending, reconcileResult: uncertain, confirmDismiss: () => approved });

  const result = await harness.controller.enable();
  assert.deepEqual(result, uncertain);
  assert.deepEqual(harness.calls, { reconcile: 1, start: 0 });

  const dismiss = harness.elements.get("#reward-dismiss-pending");
  assert.equal(dismiss.hidden, false);
  dismiss.click();
  assert.equal(harness.values.has("moltwing-pending-reward-v1"), true);

  approved = true;
  dismiss.click();
  assert.equal(harness.values.has("moltwing-pending-reward-v1"), false);
  assert.equal(dismiss.hidden, true);
  assert.deepEqual(harness.calls, { reconcile: 1, start: 0 });
});
