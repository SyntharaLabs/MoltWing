import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  createLaunchReadinessQueue,
  installMobileRewardDeferral,
  installMobileX1MainnetRequest,
} from "../js/mobile-launch-readiness.js";
import { launchWithWallet } from "../js/wallet.js";

class FakePublicKey {
  constructor(value) { this.value = String(value?.toBase58?.() || value); }
  toBase58() { return this.value; }
  toString() { return this.value; }
  toBuffer() { return new Uint8Array(32).fill(this.value.length); }
}

test("mobile X1 provider receives and returns an explicit mainnet chain", async () => {
  let received;
  const x1 = {
    async connect(options) {
      received = options;
      return { publicKey: "MobileAddress" };
    },
  };
  const root = {
    x1,
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: (query) => ({ matches: query === "(pointer: coarse)" }),
  };
  const hook = installMobileX1MainnetRequest({ root, doc: null });
  assert.equal(hook.active, true);
  const result = await root.x1.connect();
  assert.deepEqual(received, { chain: "x1:mainnet" });
  assert.deepEqual(result, { publicKey: "MobileAddress", chain: "x1:mainnet" });
});

test("desktop X1 provider connection is not wrapped", async () => {
  let received = "not-called";
  const x1 = { async connect(options) { received = options; } };
  const root = {
    x1,
    innerWidth: 1440,
    navigator: { maxTouchPoints: 0 },
    matchMedia: () => ({ matches: false }),
  };
  const hook = installMobileX1MainnetRequest({ root, doc: null });
  assert.equal(hook.active, false);
  await x1.connect();
  assert.equal(received, undefined);
});

test("mobile X1 adapter canonicalizes and synchronizes the successful connect account", async () => {
  const stale = { toBase58: () => "StaleAddress111" };
  const current = { toBase58: () => "CurrentAddress222" };
  const x1 = {
    publicKey: stale,
    async connect() { return { publicKey: current }; },
  };
  const root = {
    x1,
    solanaWeb3: { PublicKey: FakePublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const result = await root.x1.connect();
  assert.ok(result.publicKey instanceof FakePublicKey);
  assert.equal(result.publicKey.toBase58(), "CurrentAddress222");
  assert.equal(result.publicKey.toBuffer().length, 32);
  assert.equal(result.chain, "x1:mainnet");
  assert.equal(root.x1.publicKey, result.publicKey);
  assert.equal(x1.publicKey, stale, "native X1 provider state remains untouched");
});

test("mobile Backpack signer gets a canonical account and missing X1 Mainnet label", async () => {
  const backpack = {
    publicKey: "BackpackAddress333",
    async connect(options) {
      assert.equal(options, undefined, "Backpack connection arguments stay unchanged");
      return { publicKey: "BackpackAddress333" };
    },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey: FakePublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const result = await root.backpack.connect();
  assert.ok(result.publicKey instanceof FakePublicKey);
  assert.equal(result.publicKey.toBase58(), "BackpackAddress333");
  assert.equal(result.chain, "x1:mainnet");
  assert.equal(root.backpack.publicKey, result.publicKey);
  assert.equal(backpack.publicKey, "BackpackAddress333", "native Backpack state remains untouched");
});

test("mobile signer facade leaves native X1 signing state untouched", async () => {
  const nativeAddress = new PublicKey(new Uint8Array(32).fill(4));
  const nativeKey = {
    _bn: { native: true },
    toBase58: () => nativeAddress.toBase58(),
    toBuffer: () => new Uint8Array(32).fill(4),
  };
  const x1 = {
    _publicKey: nativeKey,
    get publicKey() { return this._publicKey; },
    async connect() { return { publicKey: nativeKey, chain: "x1:mainnet" }; },
    async signTransaction(transaction) {
      assert.equal(this, x1, "native signer keeps its original receiver");
      assert.equal(this._publicKey, nativeKey, "adapter never mutates wallet-private key state");
      assert.ok(this.publicKey._bn, "wallet-native key internals remain available");
      return {
        transaction,
        bytes: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }),
      };
    },
  };
  const root = {
    x1,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  assert.notEqual(root.x1, x1, "the dApp receives a facade instead of a mutated signer");
  const connected = await root.x1.connect();
  assert.ok(connected.publicKey instanceof PublicKey);
  assert.ok(root.x1.publicKey instanceof PublicKey);
  assert.equal(x1._publicKey, nativeKey);
  const transaction = new Transaction({
    feePayer: connected.publicKey,
    recentBlockhash: new PublicKey(new Uint8Array(32).fill(9)).toBase58(),
  }).add(new TransactionInstruction({
    programId: SystemProgram.programId,
    keys: [{ pubkey: connected.publicKey, isSigner: true, isWritable: true }],
    data: new Uint8Array([1, 2, 3]),
  }));
  const signed = await root.x1.signTransaction(transaction);
  assert.ok(signed.bytes.length > 0, "the real Solana transaction serializer completed");
});

test("mobile signer facade propagates genuine account changes and disconnects", async () => {
  const listeners = {};
  const x1 = {
    publicKey: { toBase58: () => "InitialAddress555" },
    on(event, listener) { listeners[event] = listener; },
    async connect() { return { publicKey: "ConnectedAddress666", chain: "x1:mainnet" }; },
  };
  const root = {
    x1,
    solanaWeb3: { PublicKey: FakePublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  await root.x1.connect();
  listeners.accountChanged({ toBase58: () => "ChangedAddress777" });
  assert.equal(root.x1.publicKey.toBase58(), "ChangedAddress777");
  listeners.disconnect();
  assert.equal(root.x1.publicKey, null);
});

test("mobile X1 adapter never overwrites an explicitly conflicting chain", async () => {
  const x1 = {
    async connect() { return { publicKey: "MobileAddress", chain: "x1:testnet" }; },
  };
  const root = {
    x1,
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  assert.deepEqual(await root.x1.connect(), { publicKey: "MobileAddress", chain: "x1:testnet" });
});

test("mobile hook wraps a provider injected immediately before the wallet tap", async () => {
  let capture;
  let received;
  const root = {
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const doc = {
    addEventListener(name, callback, useCapture) {
      assert.equal(name, "pointerdown");
      assert.equal(useCapture, true);
      capture = callback;
    },
    removeEventListener() {},
  };
  installMobileX1MainnetRequest({ root, doc });
  root.x1Wallet = {
    async connect(options) {
      received = options;
      return { publicKey: "InjectedMobileAddress" };
    },
  };
  capture();
  await root.x1Wallet.connect();
  assert.deepEqual(received, { chain: "x1:mainnet" });
});

test("mobile Launch establishes the real reward session before gameplay", async () => {
  let enables = 0;
  let opens = 0;
  let launched = 0;
  let connected = false;
  let ready = false;
  const root = {
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  assert.equal(installMobileRewardDeferral({ root }), true);
  root.__moltwingReward = {
    isReady: () => ready,
    enable: async () => {
      enables += 1;
      ready = true;
      return { ok: true, outcome: "confirmed" };
    },
  };
  const wallet = {
    getState: () => ({ connected }),
    open: () => { opens += 1; },
  };
  const options = {
    wallet,
    rewards: root.__moltwingReward,
    requireWallet: true,
    requireRewards: true,
    onLaunch: async () => { launched += 1; },
  };
  assert.equal(await launchWithWallet(options), false);
  assert.equal(opens, 1);
  assert.equal(launched, 0);
  assert.equal(enables, 0);
  connected = true;
  assert.equal(await launchWithWallet(options), true);
  assert.equal(launched, 1);
  assert.equal(enables, 1, "Launch requests exactly one real mobile reward session");
  assert.equal(root.__moltwingReward.isReady(), true);
  assert.equal(await launchWithWallet(options), true);
  assert.equal(enables, 1, "an active mobile reward session is reused without another approval");
});

test("mobile Launch stays blocked when reward-session approval is not confirmed", async () => {
  let enables = 0;
  let launches = 0;
  const blocked = [];
  const root = {
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  assert.equal(installMobileRewardDeferral({ root }), true);
  root.__moltwingReward = {
    isReady: () => false,
    enable: async () => {
      enables += 1;
      return { ok: false, outcome: "retryable", message: "Wallet approval was rejected" };
    },
  };
  const launched = await launchWithWallet({
    wallet: { getState: () => ({ connected: true }) },
    rewards: root.__moltwingReward,
    requireWallet: true,
    requireRewards: true,
    onBlocked: (message) => blocked.push(message),
    onLaunch: async () => { launches += 1; },
  });
  assert.equal(launched, false);
  assert.equal(enables, 1);
  assert.equal(launches, 0);
  assert.deepEqual(blocked, ["Wallet approval was rejected"]);
});

test("desktop reward readiness remains mandatory and unwrapped", () => {
  const reward = { isReady: () => false, enable: async () => ({ ok: false }) };
  const root = {
    __moltwingReward: reward,
    innerWidth: 1440,
    navigator: { maxTouchPoints: 0 },
    matchMedia: () => ({ matches: false }),
  };
  assert.equal(installMobileRewardDeferral({ root }), false);
  assert.equal(root.__moltwingReward, reward);
  assert.equal(root.__moltwingReward.isReady(), false);
});

test("Windows touchscreen handheld stays on the desktop reward approval path", async () => {
  let ready = false;
  let enables = 0;
  let launches = 0;
  const reward = {
    isReady: () => ready,
    enable: async () => {
      enables += 1;
      ready = true;
      return { ok: true, outcome: "confirmed" };
    },
  };
  const x1 = { async connect() { return { publicKey: "ClawAddress" }; } };
  const root = {
    x1,
    __moltwingReward: reward,
    innerWidth: 800,
    navigator: {
      maxTouchPoints: 10,
      platform: "Win32",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36 Brave/128",
    },
    matchMedia: (query) => ({ matches: query === "(pointer: coarse)" }),
  };

  const providerHook = installMobileX1MainnetRequest({ root, doc: null });
  assert.equal(providerHook.active, false, "Windows must not receive the mobile provider facade");
  assert.equal(installMobileRewardDeferral({ root }), false, "Windows must not defer reward approval");
  assert.equal(root.__moltwingReward, reward);

  const launched = await launchWithWallet({
    wallet: { getState: () => ({ connected: true }) },
    rewards: root.__moltwingReward,
    requireWallet: true,
    requireRewards: true,
    onLaunch: async () => { launches += 1; },
  });
  assert.equal(launched, true);
  assert.equal(enables, 1, "Launch prepares the desktop reward session");
  assert.equal(launches, 1);
});

test("production entry point cache-busts the mobile reward-session bridge", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /mobile-launch-readiness\.js\?v=mobile-reward-session-v8/);
});

test("an early mobile Start tap is primed synchronously, queued, and consumed exactly once", async () => {
  const states = [];
  let primes = 0;
  let launches = 0;
  const queue = createLaunchReadinessQueue({
    prime: () => { primes += 1; },
    launch: async () => { launches += 1; return true; },
    isStarted: () => launches > 0,
    render: (state) => states.push(state),
  });

  assert.equal(queue.request(), true);
  assert.equal(queue.request(), true, "a second impatient tap is coalesced");
  assert.equal(primes, 2, "every trusted tap may prime Web Audio synchronously");
  assert.equal(launches, 0);
  assert.equal(queue.state(), "queued");

  assert.equal(await queue.ready(), true);
  assert.equal(launches, 1);
  assert.equal(queue.state(), "launched");
  assert.deepEqual(states, ["loading", "queued", "launching", "launched"]);
});

test("a ready launch retries after a blocked wallet attempt but never overlaps", async () => {
  let release;
  let launches = 0;
  const queue = createLaunchReadinessQueue({
    prime() {},
    launch: () => {
      launches += 1;
      return new Promise((resolve) => { release = resolve; });
    },
    isStarted: () => false,
    render() {},
  });

  await queue.ready();
  const first = queue.request();
  const duplicate = queue.request();
  assert.equal(launches, 1);
  assert.equal(first, duplicate);
  release(false);
  assert.equal(await first, false);
  assert.equal(queue.state(), "ready");
  const retry = queue.request();
  assert.equal(launches, 2);
  release(false);
  await retry;
});

test("a load failure clears queued intent and disables launch", async () => {
  let launches = 0;
  const queue = createLaunchReadinessQueue({
    prime() {},
    launch: async () => { launches += 1; },
    render() {},
  });
  queue.request();
  queue.fail(new Error("art failed"));
  assert.equal(queue.state(), "failed");
  assert.equal(queue.request(), false);
  assert.equal(await queue.ready(), false);
  assert.equal(launches, 0);
});
