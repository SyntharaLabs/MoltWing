import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchWithWallet } from "../public/js/wallet.js";
import { RewardController } from "../public/js/reward.js";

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

function rewardHarness({ pending, reconcileResult, startResult, confirmDismiss = () => false }) {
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
        return startResult;
      },
    }),
  });
  return { controller, calls, values, elements };
}

test("desktop Launch surfaces the exact reward-session result", async () => {
  const blocked = [];
  const rewards = {
    isReady: () => false,
    enable: async () => ({ ok: false, outcome: "retryable", message: "Prior reward transaction needs attention" }),
  };
  const launched = await launchWithWallet({
    wallet: { getState: () => ({ connected: true }) },
    rewards,
    onLaunch: async () => assert.fail("blocked desktop launch must not start gameplay"),
    onBlocked: (message) => blocked.push(message),
  });
  assert.equal(launched, false);
  assert.equal(blocked.at(-1), "Prior reward transaction needs attention");
});

test("desktop title reconciles a confirmed prior claim before preparing a new session", async () => {
  const pending = {
    version: 1,
    kind: "claim",
    signature: "prior-claim-signature",
    address: "CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7",
    level: 1,
  };
  const { controller, calls, values } = rewardHarness({
    pending,
    reconcileResult: { ok: true, outcome: "confirmed", message: "Prior claim confirmed", sig: pending.signature },
    startResult: { ok: true, outcome: "confirmed", message: "Session ready", sig: null },
  });
  const result = await controller.enable();
  assert.equal(result.outcome, "confirmed");
  assert.deepEqual(calls, { reconcile: 1, start: 1 });
  assert.equal(values.has("moltwing-pending-reward-v1"), false);
  assert.equal(controller.session.active, true);
});

test("desktop title preserves an uncertain prior claim and reports it without rebroadcast", async () => {
  const pending = {
    version: 1,
    kind: "claim",
    signature: "prior-claim-signature",
    address: "CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7",
    level: 1,
  };
  const uncertain = { ok: false, outcome: "uncertain", message: "Transaction is still pending", sig: pending.signature };
  const { controller, calls, values } = rewardHarness({ pending, reconcileResult: uncertain, startResult: null });
  const result = await controller.enable();
  assert.deepEqual(result, uncertain);
  assert.deepEqual(calls, { reconcile: 1, start: 0 });
  assert.equal(values.has("moltwing-pending-reward-v1"), true);
});

test("desktop title requires explicit confirmation before dismissing an uncertain local claim record", async () => {
  const pending = {
    version: 1,
    kind: "claim",
    signature: "unresolved-prior-claim",
    address: "CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7",
    level: 1,
  };
  let approved = false;
  const uncertain = { ok: false, outcome: "uncertain", message: "Transaction was not found in X1 history", sig: pending.signature };
  const harness = rewardHarness({
    pending,
    reconcileResult: uncertain,
    startResult: null,
    confirmDismiss: () => approved,
  });

  await harness.controller.enable();
  const dismiss = harness.elements.get("#reward-dismiss-pending");
  assert.equal(dismiss.hidden, false);
  assert.match(dismiss.textContent, /dismiss unresolved local record/i);

  dismiss.click();
  assert.equal(harness.values.has("moltwing-pending-reward-v1"), true);

  approved = true;
  dismiss.click();
  assert.equal(harness.values.has("moltwing-pending-reward-v1"), false);
  assert.equal(dismiss.hidden, true);
  assert.deepEqual(harness.calls, { reconcile: 1, start: 0 });
});

test("desktop title clears a definitively failed prior claim before preparing a new session", async () => {
  const pending = {
    version: 1,
    kind: "claim",
    signature: "failed-prior-claim",
    address: "CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7",
    level: 1,
  };
  const { controller, calls, values } = rewardHarness({
    pending,
    reconcileResult: { ok: false, outcome: "retryable", message: "Prior transaction failed", sig: pending.signature },
    startResult: { ok: true, outcome: "confirmed", message: "Session ready", sig: null },
  });
  const result = await controller.enable();
  assert.equal(result.outcome, "confirmed");
  assert.deepEqual(calls, { reconcile: 1, start: 1 });
  assert.equal(values.has("moltwing-pending-reward-v1"), false);
});

test("desktop title never checks or replaces a pending transaction owned by another wallet", async () => {
  const pending = {
    version: 1,
    kind: "claim",
    signature: "other-wallet-claim",
    address: "CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7",
    level: 1,
  };
  const harness = rewardHarness({ pending, reconcileResult: null, startResult: null });
  harness.controller.wallet.getState = () => ({
    connected: true,
    kind: "x1",
    address: "DifferentWallet111111111111111111111111111111",
    network: "X1 Mainnet",
    runAddress: "",
  });
  const result = await harness.controller.enable();
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /pending reward transaction/i);
  assert.deepEqual(harness.calls, { reconcile: 0, start: 0 });
  assert.equal(harness.values.has("moltwing-pending-reward-v1"), true);
});

test("desktop title copy contains no generic pre-launch reward approval instruction", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const wallet = fs.readFileSync(new URL("../public/js/wallet.js", import.meta.url), "utf8");
  assert.doesNotMatch(`${html}\n${wallet}`, /Approve level rewards in X1 Wallet before launch/i);
});

test("desktop title includes a hidden explicit unresolved-record recovery control", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /<button id="reward-dismiss-pending"[^>]*hidden[^>]*>DISMISS UNRESOLVED LOCAL RECORD<\/button>/);
});

test("desktop production loads one wallet module identity", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const main = fs.readFileSync(new URL("../public/js/main.js", import.meta.url), "utf8");
  assert.match(main, /from "\.\/wallet\.js\?v=desktop-launch-v2"/);
  assert.doesNotMatch(html, /<script[^>]+src="js\/wallet\.js\?/);
});
