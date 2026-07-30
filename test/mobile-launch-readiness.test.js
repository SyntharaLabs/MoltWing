import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  createLaunchReadinessQueue,
  installMobileRewardDeferral,
  installMobileWalletApiFacade,
  installMobileWalletControllerFacade,
  installMobileX1MainnetRequest,
} from "../js/mobile-launch-readiness.js";
import { launchWithWallet, WalletController } from "../js/wallet.js?v=desktop-launch-v2";
import { classifySigningContext, normalizeSignedTransaction } from "../js/reward.js";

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

test("mobile Backpack canonicalizes its generic mainnet-beta label to X1 Mainnet", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  const backpack = {
    publicKey: address.toBase58(),
    async connect() {
      return { publicKey: address.toBase58(), network: "mainnet-beta" };
    },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const wallet = new WalletController({ root, retryDelay: 0 });
  const connected = await wallet.connect("backpack");
  assert.equal(connected.address, address.toBase58());
  assert.equal(connected.network, "x1:mainnet");
});

test("mobile Backpack preserves an explicitly named non-X1 network conflict", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  const backpack = {
    publicKey: address.toBase58(),
    async connect() {
      return { publicKey: address.toBase58(), network: "solana:mainnet" };
    },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const wallet = new WalletController({ root, retryDelay: 0 });
  const connected = await wallet.connect("backpack");
  assert.equal(connected.network, "NETWORK CONFLICT: solana:mainnet");
});

test("mobile Backpack never masks an explicit conflicting chain behind a generic network label", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  const backpack = {
    publicKey: address.toBase58(),
    async connect() {
      return {
        publicKey: address.toBase58(),
        network: "mainnet-beta",
        chain: "solana:mainnet",
      };
    },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const connected = await root.backpack.connect();
  assert.equal(connected.network, "NETWORK CONFLICT: mainnet-beta | solana:mainnet");
  assert.equal(connected.chain, "solana:mainnet");
});

test("mobile Backpack accepts mainnet alias but preserves devnet behind an empty network field", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  let response = { publicKey: address.toBase58(), network: "mainnet" };
  const backpack = {
    publicKey: address.toBase58(),
    async connect() { return response; },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const generic = await root.backpack.connect();
  assert.equal(generic.network, "x1:mainnet");
  assert.equal(generic.chain, "x1:mainnet");
  response = { publicKey: address.toBase58(), network: "", chain: "devnet" };
  const conflict = await root.backpack.connect();
  assert.equal(conflict.network, "NETWORK CONFLICT: devnet");
  assert.equal(conflict.chain, "devnet");
});

test("mobile Backpack never discards populated numeric chain identifiers", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  let response = {
    publicKey: address.toBase58(),
    network: "mainnet",
    chainId: 0,
  };
  const backpack = {
    publicKey: address.toBase58(),
    async connect() { return response; },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const chainIdConflict = await root.backpack.connect();
  assert.equal(chainIdConflict.network, "NETWORK CONFLICT: mainnet | 0");
  assert.equal(chainIdConflict.chainId, 0);
  assert.equal(chainIdConflict.chain, undefined);
  response = {
    publicKey: address.toBase58(),
    network: "mainnet-beta",
    networkId: 0,
  };
  const networkIdConflict = await root.backpack.connect();
  assert.equal(networkIdConflict.network, "NETWORK CONFLICT: mainnet-beta | 0");
  assert.equal(networkIdConflict.networkId, 0);
  assert.equal(networkIdConflict.chain, undefined);
});

test("mobile Backpack conflicting metadata is blocked by the real signing classifier", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  let response = {
    publicKey: address.toBase58(),
    network: "x1:mainnet",
    chain: "solana:mainnet",
  };
  const backpack = {
    publicKey: address.toBase58(),
    async connect() { return response; },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const wallet = new WalletController({ root, retryDelay: 0 });
  await wallet.connect("backpack");
  wallet.pinRunAddress();
  let context = classifySigningContext(wallet.snapshot());
  assert.equal(context.ok, false);
  assert.equal(context.code, "wrong-network");
  response = {
    publicKey: address.toBase58(),
    chain: "x1:mainnet",
    chainId: 0,
  };
  await wallet.connect("backpack");
  context = classifySigningContext(wallet.snapshot());
  assert.equal(context.ok, false);
  assert.equal(context.code, "wrong-network");
});

test("mobile Backpack treats malformed X1 Mainnet substrings as explicit conflicts", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(8));
  let network = "x1:notmainnet";
  const backpack = {
    publicKey: address.toBase58(),
    async connect() { return { publicKey: address.toBase58(), network }; },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  for (const malformed of ["x1:notmainnet", "x1:mainnetevil", "mainnetevil:x1"]) {
    network = malformed;
    const connected = await root.backpack.connect();
    assert.equal(connected.network, `NETWORK CONFLICT: ${malformed}`);
  }
});

test("malformed X1 substring without an account never enters the exact-X1 consistency path", async () => {
  const backpack = {
    publicKey: null,
    async connect() { return { publicKey: "", network: "x1:mainnetevil" }; },
  };
  const root = {
    backpack,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const connected = await root.backpack.connect();
  assert.equal(connected.network, "NETWORK CONFLICT: x1:mainnetevil");
  assert.equal(connected.publicKey, "");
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

test("mobile X1 rebuilds an incomplete prototype-compatible public key before transaction construction", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(7));
  const incomplete = Object.create(PublicKey.prototype);
  Object.defineProperties(incomplete, {
    toBase58: { value: () => address.toBase58() },
    toString: { value: () => address.toBase58() },
  });
  assert.ok(incomplete instanceof PublicKey);
  assert.equal(incomplete._bn, undefined, "fixture reproduces the missing X1 Wallet internal");
  const x1 = {
    publicKey: incomplete,
    async connect() { return { publicKey: incomplete, chain: "x1:mainnet" }; },
  };
  const root = {
    x1,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  installMobileX1MainnetRequest({ root, doc: null });
  const connected = await root.x1.connect();
  assert.notEqual(connected.publicKey, incomplete);
  assert.ok(connected.publicKey instanceof PublicKey);
  const transaction = new Transaction({
    feePayer: connected.publicKey,
    recentBlockhash: new PublicKey(new Uint8Array(32).fill(9)).toBase58(),
  }).add(new TransactionInstruction({
    programId: SystemProgram.programId,
    keys: [{ pubkey: connected.publicKey, isSigner: true, isWritable: true }],
    data: new Uint8Array([1, 2, 3]),
  }));
  assert.doesNotThrow(() => transaction.serializeMessage());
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
  assert.deepEqual(await root.x1.connect(), {
    publicKey: "MobileAddress",
    chain: "x1:testnet",
    network: "NETWORK CONFLICT: x1:testnet",
  });
});

test("mobile X1 canonicalizes generic Mainnet after an explicit X1 Mainnet request", async () => {
  const x1 = {
    publicKey: "CurrentAddress222",
    async connect(options) {
      assert.equal(options.chain, "x1:mainnet");
      return { publicKey: "CurrentAddress222", network: "mainnet-beta" };
    },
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
  assert.equal(result.network, "x1:mainnet");
  assert.equal(result.chain, "x1:mainnet");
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

test("mobile wallet API facade works when injected X1 globals are read-only", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(11));
  const incompleteKey = Object.create(PublicKey.prototype);
  incompleteKey.toBase58 = () => address.toBase58();
  incompleteKey.toBuffer = () => address.toBuffer();
  const native = {
    publicKey: incompleteKey,
    async connect(options) {
      assert.equal(options.chain, "x1:mainnet");
      return { publicKey: incompleteKey, network: "mainnet-beta" };
    },
    async signTransaction(transaction) {
      assert.equal(this, native, "native signer receiver remains untouched");
      transaction._compile();
      transaction._addSignature(this.publicKey, new Uint8Array(64).fill(7));
      return transaction;
    },
  };
  const root = {
    solanaWeb3: { PublicKey, Transaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  Object.defineProperty(root, "x1", {
    value: native,
    writable: false,
    configurable: false,
  });
  const controller = new WalletController({ root, retryDelay: 0 });
  assert.equal(installMobileWalletControllerFacade({ root }), true);
  assert.equal(installMobileWalletApiFacade({ root }), true);
  const nativeApi = Object.freeze({
    getState: () => controller.snapshot(),
    getProvider: () => controller.provider,
    pinRunAddress: () => controller.pinRunAddress(),
    open() {},
  });
  root.__moltwingWallet = nativeApi;
  await controller.connect("x1");
  const mobileApi = root.__moltwingWallet;
  assert.notEqual(mobileApi, nativeApi);
  assert.equal(root.x1, native, "wallet-owned global remains untouched");
  assert.equal(mobileApi.getState().network, "x1:mainnet");
  const signer = mobileApi.getProvider();
  assert.notEqual(signer, native);
  assert.ok(signer.publicKey instanceof PublicKey);
  assert.equal(signer.publicKey.toBase58(), address.toBase58());
  const transaction = new Transaction({
    feePayer: address,
    recentBlockhash: address.toBase58(),
  });
  transaction.add(new TransactionInstruction({
    programId: SystemProgram.programId,
    keys: [{ pubkey: address, isSigner: true, isWritable: false }],
    data: new Uint8Array(),
  }));
  const signed = await signer.signTransaction(transaction);
  assert.equal(signed, transaction);
  assert.equal(transaction.signatures.length, 1);
  assert.ok(transaction.signatures[0].publicKey instanceof PublicKey);
  assert.equal(Object.hasOwn(transaction, "addSignature"), false);
  assert.equal(Object.hasOwn(transaction, "_addSignature"), false);
  assert.equal(incompleteKey._bn, undefined, "native wallet key remains untouched");
});

test("mobile X1 signer canonicalizes a key when native code bypasses instance wrappers", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(12));
  const incompleteKey = Object.create(PublicKey.prototype);
  const foreignPrivateKeyError = runInNewContext(
    `new TypeError("Cannot read properties of undefined (reading 'eq')")`,
  );
  incompleteKey.toBase58 = () => address.toBase58();
  incompleteKey.toBuffer = () => address.toBuffer();
  incompleteKey.equals = () => { throw foreignPrivateKeyError; };
  const native = {
    publicKey: incompleteKey,
    async signTransaction(transaction) {
      assert.equal(this, native);
      transaction._compile();
      Transaction.prototype._addSignature.call(
        transaction,
        this.publicKey,
        new Uint8Array(64).fill(8),
      );
      return transaction;
    },
  };
  const state = {
    connected: true,
    kind: "x1",
    address: address.toBase58(),
    runAddress: address.toBase58(),
    network: "x1:mainnet",
  };
  const root = {
    solanaWeb3: { PublicKey, Transaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: {
      getState: () => state,
      getProvider: () => native,
      pinRunAddress: () => state.runAddress,
      open() {},
    },
  };
  installMobileWalletApiFacade({ root });
  const transaction = new Transaction({
    feePayer: address,
    recentBlockhash: address.toBase58(),
  });
  transaction.add(new TransactionInstruction({
    programId: SystemProgram.programId,
    keys: [{ pubkey: address, isSigner: true, isWritable: false }],
    data: new Uint8Array(),
  }));
  const signed = await root.__moltwingWallet.getProvider().signTransaction(transaction);
  assert.equal(signed, transaction);
  assert.equal(transaction.signatures.length, 1);
  assert.ok(transaction.signatures[0].publicKey instanceof PublicKey);
  assert.equal(incompleteKey._bn, undefined, "native wallet key remains untouched");
});

test("mobile X1 signer never swallows an unrelated prototype lookup error", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(13));
  const nativeKey = {
    toBase58: () => address.toBase58(),
    toBuffer: () => address.toBuffer(),
    equals() { throw new TypeError("unrelated signer lookup exploded"); },
  };
  let calls = 0;
  const native = {
    publicKey: nativeKey,
    async signTransaction(transaction) {
      calls += 1;
      transaction._compile();
      Transaction.prototype._addSignature.call(
        transaction,
        nativeKey,
        new Uint8Array(64).fill(9),
      );
      return transaction;
    },
  };
  const state = {
    connected: true,
    kind: "x1",
    address: address.toBase58(),
    runAddress: address.toBase58(),
    network: "x1:mainnet",
  };
  const root = {
    solanaWeb3: { PublicKey, Transaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: { getState: () => state, getProvider: () => native },
  };
  installMobileWalletApiFacade({ root });
  const transaction = new Transaction({
    feePayer: address,
    recentBlockhash: address.toBase58(),
  }).add(SystemProgram.transfer({
    fromPubkey: address,
    toPubkey: new PublicKey(new Uint8Array(32).fill(14)),
    lamports: 1,
  }));
  await assert.rejects(
    root.__moltwingWallet.getProvider().signTransaction(transaction),
    /unrelated signer lookup exploded/,
  );
  assert.equal(calls, 1);
  assert.equal(Object.hasOwn(transaction, "addSignature"), false);
  assert.equal(Object.hasOwn(transaction, "_addSignature"), false);
});

test("mobile X1 signer rejects every near-match private-key error message", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(15));
  const cases = [
    ["TypeError", "cannot read properties of undefined (reading 'eq')"],
    ["TypeError", "Cannot read properties of undefined (reading \"eq\")"],
    ["TypeError", "Cannot read properties of undefined (reading 'eq')!"],
    ["TypeError", "prefix: Cannot read properties of undefined (reading 'eq')"],
    ["TypeError", "undefined is not an object (evaluating 'publickey._bn')"],
    ["TypeError", "undefined is not an object (evaluating 'publicKey._bn') suffix"],
    ["Error", "Cannot read properties of undefined (reading 'eq')"],
  ];
  for (const [name, message] of cases) {
    const foreignError = runInNewContext(
      `Object.assign(new Error(${JSON.stringify(message)}), { name: ${JSON.stringify(name)} })`,
    );
    const nativeKey = {
      toBase58: () => address.toBase58(),
      toBuffer: () => address.toBuffer(),
      equals() { throw foreignError; },
    };
    const native = {
      publicKey: nativeKey,
      async signTransaction(transaction) {
        transaction._compile();
        Transaction.prototype._addSignature.call(
          transaction,
          nativeKey,
          new Uint8Array(64).fill(7),
        );
        return transaction;
      },
    };
    const state = {
      connected: true,
      kind: "x1",
      address: address.toBase58(),
      runAddress: address.toBase58(),
      network: "x1:mainnet",
    };
    const root = {
      solanaWeb3: { PublicKey, Transaction },
      innerWidth: 390,
      navigator: { maxTouchPoints: 5 },
      matchMedia: () => ({ matches: true }),
      __moltwingWallet: { getState: () => state, getProvider: () => native },
    };
    installMobileWalletApiFacade({ root });
    const transaction = new Transaction({
      feePayer: address,
      recentBlockhash: address.toBase58(),
    }).add(SystemProgram.transfer({
      fromPubkey: address,
      toPubkey: new PublicKey(new Uint8Array(32).fill(16)),
      lamports: 1,
    }));
    let thrown;
    try { await root.__moltwingWallet.getProvider().signTransaction(transaction); }
    catch (error) { thrown = error; }
    assert.equal(thrown, foreignError, `${name}: ${message}`);
    assert.equal(Object.hasOwn(transaction, "addSignature"), false);
    assert.equal(Object.hasOwn(transaction, "_addSignature"), false);
  }
});

test("mobile signer facade normalizes a Backpack cross-realm transaction object", async () => {
  const keypair = Keypair.fromSeed(new Uint8Array(32).fill(23));
  let receivedTransaction;
  const native = {
    publicKey: keypair.publicKey,
    async signTransaction(transaction) {
      receivedTransaction = transaction;
      transaction.partialSign(keypair);
      const raw = transaction.serialize();
      return Object.create(null, {
        serialize: { value: () => raw },
      });
    },
  };
  const state = {
    connected: true,
    kind: "backpack",
    address: keypair.publicKey.toBase58(),
    runAddress: keypair.publicKey.toBase58(),
    network: "x1:mainnet",
  };
  const root = {
    solanaWeb3: { PublicKey, Transaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: {
      getState: () => state,
      getProvider: () => native,
      pinRunAddress: () => state.runAddress,
      open() {},
    },
  };
  installMobileWalletApiFacade({ root });
  const transaction = new Transaction({
    feePayer: keypair.publicKey,
    recentBlockhash: new PublicKey(new Uint8Array(32).fill(24)).toBase58(),
  }).add(SystemProgram.transfer({
    fromPubkey: keypair.publicKey,
    toPubkey: new PublicKey(new Uint8Array(32).fill(25)),
    lamports: 1,
  }));
  const response = await root.__moltwingWallet.getProvider().signTransaction(transaction);
  assert.equal(receivedTransaction, transaction, "Backpack receives the exact original transaction");
  assert.ok(response._signedBytes instanceof Uint8Array);
  const normalized = normalizeSignedTransaction({ Transaction }, response);
  assert.equal(normalized.transaction.verifySignatures(), true);
  assert.deepEqual([...normalized.transaction.serializeMessage()], [...transaction.serializeMessage()]);
  assert.equal(Object.hasOwn(transaction, "addSignature"), false);
  assert.equal(Object.hasOwn(transaction, "_addSignature"), false);
});

test("mobile signer copies only the exact direct binary view returned by a wallet bridge", async () => {
  const keypair = Keypair.fromSeed(new Uint8Array(32).fill(28));
  let expectedRaw;
  const provider = {
    publicKey: keypair.publicKey,
    async signTransaction(transaction) {
      transaction.partialSign(keypair);
      expectedRaw = new Uint8Array(transaction.serialize());
      const framed = new Uint8Array(expectedRaw.length + 8).fill(0xa5);
      framed.set(expectedRaw, 3);
      return framed.subarray(3, 3 + expectedRaw.length);
    },
  };
  const state = {
    connected: true,
    address: keypair.publicKey.toBase58(),
    runAddress: keypair.publicKey.toBase58(),
    network: "x1:mainnet",
  };
  const root = {
    solanaWeb3: { PublicKey, Transaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: { getState: () => state, getProvider: () => provider },
  };
  installMobileWalletApiFacade({ root });
  const transaction = new Transaction({
    feePayer: keypair.publicKey,
    recentBlockhash: new PublicKey(new Uint8Array(32).fill(29)).toBase58(),
  }).add(SystemProgram.transfer({
    fromPubkey: keypair.publicKey,
    toPubkey: new PublicKey(new Uint8Array(32).fill(30)),
    lamports: 1,
  }));
  const response = await root.__moltwingWallet.getProvider().signTransaction(transaction);
  assert.deepEqual([...response._signedBytes], [...expectedRaw]);
  assert.notEqual(response._signedBytes.buffer, expectedRaw.buffer);
  const normalized = normalizeSignedTransaction({ Transaction }, response);
  assert.equal(normalized.transaction.verifySignatures(), true);
  assert.deepEqual([...normalized.transaction.serializeMessage()], [...transaction.serializeMessage()]);
});

test("mobile signer restores both exact transaction method descriptors after rejection", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(26));
  let calls = 0;
  const provider = {
    publicKey: address,
    async signTransaction() {
      calls += 1;
      throw new Error("approval rejected");
    },
  };
  const state = {
    connected: true,
    address: address.toBase58(),
    runAddress: address.toBase58(),
    network: "x1:mainnet",
  };
  const root = {
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: { getState: () => state, getProvider: () => provider },
  };
  installMobileWalletApiFacade({ root });
  const transaction = new Transaction();
  Object.defineProperty(transaction, "addSignature", {
    configurable: true,
    enumerable: true,
    writable: false,
    value: Transaction.prototype.addSignature,
  });
  Object.defineProperty(transaction, "_addSignature", {
    configurable: true,
    enumerable: false,
    writable: false,
    value: Transaction.prototype._addSignature,
  });
  const beforeAdd = Object.getOwnPropertyDescriptor(transaction, "addSignature");
  const beforeInternal = Object.getOwnPropertyDescriptor(transaction, "_addSignature");
  await assert.rejects(
    root.__moltwingWallet.getProvider().signTransaction(transaction),
    /approval rejected/,
  );
  assert.equal(calls, 1);
  assert.deepEqual(Object.getOwnPropertyDescriptor(transaction, "addSignature"), beforeAdd);
  assert.deepEqual(Object.getOwnPropertyDescriptor(transaction, "_addSignature"), beforeInternal);
});

test("mobile signer fails closed before approval when both signature methods cannot be intercepted", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(27));
  let calls = 0;
  const provider = {
    publicKey: address,
    async signTransaction() { calls += 1; },
  };
  const state = {
    connected: true,
    address: address.toBase58(),
    runAddress: address.toBase58(),
    network: "x1:mainnet",
  };
  const root = {
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: { getState: () => state, getProvider: () => provider },
  };
  installMobileWalletApiFacade({ root });
  const transaction = Object.preventExtensions(new Transaction());
  await assert.rejects(
    root.__moltwingWallet.getProvider().signTransaction(transaction),
    /signature boundary is unavailable/,
  );
  assert.equal(calls, 0);
  assert.equal(Object.hasOwn(transaction, "addSignature"), false);
  assert.equal(Object.hasOwn(transaction, "_addSignature"), false);
});

test("mobile wallet API facade canonicalizes Backpack state behind a read-only global", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(12));
  const native = {
    publicKey: address.toBase58(),
    async connect() {
      return { publicKey: address.toBase58(), network: "mainnet-beta" };
    },
  };
  const root = {
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  Object.defineProperty(root, "backpack", {
    value: native,
    writable: false,
    configurable: false,
  });
  const controller = new WalletController({ root, retryDelay: 0 });
  assert.equal(installMobileWalletControllerFacade({ root }), true);
  installMobileWalletApiFacade({ root });
  root.__moltwingWallet = Object.freeze({
    getState: () => controller.snapshot(),
    getProvider: () => controller.provider,
    pinRunAddress: () => controller.pinRunAddress(),
    open() {},
  });
  await controller.connect("backpack");
  assert.equal(controller.snapshot().network, "x1:mainnet", "mobile controller receives the full normalized result");
  assert.equal(root.__moltwingWallet.getState().network, "x1:mainnet");
  assert.equal(root.backpack, native, "wallet-owned Backpack global remains untouched");
});

test("mobile wallet API facade accepts request-only Backpack generic Mainnet", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(13));
  let requests = 0;
  const native = {
    name: "Backpack",
    publicKey: address.toBase58(),
    async request(payload) {
      requests += 1;
      assert.deepEqual(payload, { method: "connect" });
      return { publicKey: address.toBase58(), network: "mainnet-beta" };
    },
  };
  const root = {
    backpack: native,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const controller = new WalletController({ root, retryDelay: 0 });
  assert.equal(installMobileWalletControllerFacade({ root }), true);
  installMobileWalletApiFacade({ root });
  root.__moltwingWallet = Object.freeze({
    getState: () => controller.snapshot(),
    getProvider: () => controller.provider,
    pinRunAddress: () => controller.pinRunAddress(),
    open() {},
  });
  await controller.connect("backpack");
  root.__moltwingWallet.pinRunAddress();
  const state = root.__moltwingWallet.getState();
  assert.equal(requests, 1);
  assert.equal(state.network, "x1:mainnet");
  assert.equal(classifySigningContext(state).ok, true);
});

test("request-only X1 never canonicalizes generic Mainnet without an explicit chain request", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(19));
  let seen;
  const native = {
    async request(payload) {
      seen = payload;
      return { publicKey: address.toBase58(), network: "mainnet-beta" };
    },
  };
  const root = {
    x1: native,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const controller = new WalletController({ root, retryDelay: 0 });
  installMobileWalletControllerFacade({ root });
  const state = await controller.connect("x1");
  assert.deepEqual(seen, { method: "connect" });
  assert.equal(state.network, "mainnet-beta");
  assert.equal(classifySigningContext({ ...state, runAddress: state.address }).ok, false);
});

test("request-only Backpack cannot hide an explicit conflicting chain", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(14));
  const native = {
    publicKey: address.toBase58(),
    async request(payload) {
      assert.deepEqual(payload, { method: "connect" });
      return {
        publicKey: address.toBase58(),
        network: "mainnet-beta",
        chain: "solana:mainnet",
      };
    },
  };
  const root = {
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  Object.defineProperty(root, "backpack", {
    value: native,
    writable: false,
    configurable: false,
  });
  const controller = new WalletController({ root, retryDelay: 0 });
  installMobileWalletControllerFacade({ root });
  installMobileWalletApiFacade({ root });
  root.__moltwingWallet = Object.freeze({
    getState: () => controller.snapshot(),
    getProvider: () => controller.provider,
    pinRunAddress: () => controller.pinRunAddress(),
    open() {},
  });
  await controller.connect("backpack");
  root.__moltwingWallet.pinRunAddress();
  const state = root.__moltwingWallet.getState();
  assert.equal(state.network, "NETWORK CONFLICT: mainnet-beta | solana:mainnet");
  assert.equal(classifySigningContext(state).ok, false);
  assert.equal(root.backpack, native);
});

test("delayed request-only Backpack injection still preserves explicit conflicts", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(15));
  const root = {
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const controller = new WalletController({ root, retryDelay: 10 });
  installMobileWalletControllerFacade({ root });
  const connecting = controller.connect("backpack");
  setTimeout(() => {
    Object.defineProperty(root, "backpack", {
      configurable: false,
      writable: false,
      value: {
        async request() {
          return {
            publicKey: address.toBase58(),
            network: "mainnet-beta",
            chain: "solana:mainnet",
          };
        },
      },
    });
  }, 0);
  const state = await connecting;
  assert.equal(state.network, "NETWORK CONFLICT: mainnet-beta | solana:mainnet");
  assert.equal(classifySigningContext({ ...state, runAddress: state.address }).ok, false);
});

test("request-only Backpack provider metadata participates in conflict checks", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(16));
  const native = {
    chain: "solana:mainnet",
    async request() {
      return { publicKey: address.toBase58(), network: "mainnet-beta" };
    },
  };
  const root = {
    backpack: native,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const controller = new WalletController({ root, retryDelay: 0 });
  installMobileWalletControllerFacade({ root });
  const state = await controller.connect("backpack");
  assert.equal(state.network, "NETWORK CONFLICT: mainnet-beta | solana:mainnet");
  assert.equal(classifySigningContext({ ...state, runAddress: state.address }).ok, false);
});

test("Backpack network listener events preserve complete conflict metadata", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(17));
  const listeners = new Map();
  const native = {
    async request() {
      return { publicKey: address.toBase58(), network: "mainnet-beta" };
    },
    on(event, listener) {
      const bucket = listeners.get(event) || [];
      bucket.push(listener);
      listeners.set(event, bucket);
    },
    off() {},
  };
  const root = {
    backpack: native,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const controller = new WalletController({ root, retryDelay: 0 });
  installMobileWalletControllerFacade({ root });
  await controller.connect("backpack");
  for (const listener of listeners.get("chainChanged") || [])
    listener({
      name: "x1:mainnet",
      network: "mainnet-beta",
      chain: "devnet",
      chainId: "x1:mainnet",
    });
  const state = controller.snapshot();
  assert.equal(state.network, "NETWORK CONFLICT: mainnet-beta | devnet | x1:mainnet");
  assert.equal(classifySigningContext({ ...state, runAddress: state.address }).ok, false);
});

test("overlapping mobile Connect taps share one request and restore the exact root", async () => {
  const address = new PublicKey(new Uint8Array(32).fill(18));
  let requests = 0;
  let resolveRequest;
  const native = {
    request() {
      requests += 1;
      return new Promise((resolve) => { resolveRequest = resolve; });
    },
  };
  const root = {
    backpack: native,
    solanaWeb3: { PublicKey },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  const controller = new WalletController({ root, retryDelay: 0 });
  installMobileWalletControllerFacade({ root });
  const first = controller.connect("backpack");
  const second = controller.connect("backpack");
  await Promise.resolve();
  assert.equal(requests, 1);
  resolveRequest({ publicKey: address.toBase58(), network: "mainnet-beta" });
  const [firstState, secondState] = await Promise.all([first, second]);
  assert.equal(firstState.network, "x1:mainnet");
  assert.equal(secondState.network, "x1:mainnet");
  assert.equal(controller.root, root);
  assert.equal(controller.provider === native, false);
});

test("mobile wallet API facade preserves explicit Backpack conflicts", () => {
  const source = Object.freeze({
    getState: () => Object.freeze({
      connected: true,
      kind: "backpack",
      address: "BackpackAddress",
      network: "solana:mainnet",
      runAddress: "BackpackAddress",
    }),
    getProvider: () => null,
    pinRunAddress() {},
    open() {},
  });
  const root = {
    __moltwingWallet: source,
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
  };
  assert.equal(installMobileWalletApiFacade({ root }), true);
  assert.equal(root.__moltwingWallet.getState().network, "solana:mainnet");
  assert.equal(classifySigningContext(root.__moltwingWallet.getState()).ok, false);
});

test("desktop and Windows never install or use the app-owned mobile wallet facade", async () => {
  for (const root of [
    { innerWidth: 1440, navigator: { maxTouchPoints: 0 }, matchMedia: () => ({ matches: false }) },
    { innerWidth: 800, navigator: { maxTouchPoints: 10, userAgent: "Windows 11", platform: "Win32" }, matchMedia: () => ({ matches: true }) },
  ]) {
    const source = Object.freeze({ getState: () => ({ connected: true }) });
    root.__moltwingWallet = source;
    assert.equal(installMobileWalletApiFacade({ root }), false);
    assert.equal(root.__moltwingWallet, source);
    const native = {
      publicKey: "DesktopAddress111",
      async connect() {
        return { publicKey: "DesktopAddress111", network: "X1 Mainnet" };
      },
    };
    root.x1 = native;
    const controller = new WalletController({ root, retryDelay: 0 });
    const state = await controller.connect("x1");
    assert.equal(controller.provider, native);
    assert.equal(state.network, "X1 Mainnet");
  }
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

test("production entry point cache-busts the physical mobile wallet correction", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /mobile-launch-readiness\.js\?v=mobile-x1-prototype-signing-v13/);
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
