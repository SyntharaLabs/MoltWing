import test from "node:test";
import assert from "node:assert/strict";
import {
  createLaunchReadinessQueue,
  installMobileX1MainnetRequest,
} from "../js/mobile-launch-readiness.js";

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
  const result = await x1.connect();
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
  const result = await x1.connect();
  assert.ok(result.publicKey instanceof FakePublicKey);
  assert.equal(result.publicKey.toBase58(), "CurrentAddress222");
  assert.equal(result.publicKey.toBuffer().length, 32);
  assert.equal(result.chain, "x1:mainnet");
  assert.equal(x1.publicKey, result.publicKey);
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
  const result = await backpack.connect();
  assert.ok(result.publicKey instanceof FakePublicKey);
  assert.equal(result.publicKey.toBase58(), "BackpackAddress333");
  assert.equal(result.chain, "x1:mainnet");
  assert.equal(backpack.publicKey, result.publicKey);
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
  assert.deepEqual(await x1.connect(), { publicKey: "MobileAddress", chain: "x1:testnet" });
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
  root.x1Wallet = { async connect(options) { received = options; } };
  capture();
  await root.x1Wallet.connect();
  assert.deepEqual(received, { chain: "x1:mainnet" });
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
