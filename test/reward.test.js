import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { runInNewContext } from "node:vm";
import {
  CHAIN,
  START_SESSION_DISCRIMINATOR,
  RewardChainClient,
  RewardController,
  buildClaimTransaction,
  buildClaimWaveData,
  buildStartSessionTransaction,
  classifyClaimException,
  classifySignatureStatus,
  classifySigningContext,
  deriveRewardAccounts,
  memoForLevel,
  onChainFailureResult,
  operationForRecovery,
  recoveryForResult,
  rewardPreview,
  rewardForLevel,
  settleConfirmedOnce,
} from "../js/reward.js";
import { installMobileWalletApiFacade } from "../js/mobile-launch-readiness.js";

const here = new URL("../", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, here), "utf8");

const fakeKeyLabels = new Map();
class FakePublicKey {
  constructor(value) { this.value = String(value); }
  toString() { return this.value; }
  toBase58() { return this.value; }
  toBuffer() {
    const source = new TextEncoder().encode(this.value), bytes = new Uint8Array(32);
    for (let index = 0; index < source.length; index += 1) bytes[index % 32] ^= source[index];
    fakeKeyLabels.set(Buffer.from(bytes).toString("hex"), this.value);
    return bytes;
  }
  static findProgramAddressSync(seeds, program) {
    const labels = seeds.map((seed) => fakeKeyLabels.get(Buffer.from(seed).toString("hex")) || new TextDecoder().decode(seed));
    return [new FakePublicKey(`pda:${program}:${labels.join("|")}`), 254];
  }
}
class FakeInstruction { constructor(value) { Object.assign(this, value); } }
class FakeTransaction {
  constructor() { this.instructions = []; this.signatures = []; }
  add(...instructions) { this.instructions.push(...instructions); return this; }
  addSignature() {}
  _addSignature() {}
  compileMessage() { return { transaction: this }; }
  serializeMessage() { return new TextEncoder().encode(`${this.feePayer}|${this.recentBlockhash}|${this.instructions.length}`); }
  serialize() { return Uint8Array.from([1, 2, 3]); }
  static from(raw) {
    assert.deepEqual([...raw], [1, 2, 3]);
    const tx = new FakeTransaction();
    tx.feePayer = new FakePublicKey("wallet");
    tx.recentBlockhash = "recent";
    tx.instructions = [{}];
    tx.signatures = [{ publicKey: new FakePublicKey("wallet"), signature: SIGNATURE_BYTES }];
    return tx;
  }
}
const web3 = {
  PublicKey: FakePublicKey,
  TransactionInstruction: FakeInstruction,
  Transaction: FakeTransaction,
  SystemProgram: { programId: new FakePublicKey("system") },
};
const pkText = (entry) => entry.pubkey.toString();

test("chain constants exactly pin the proven X1 program deployment", () => {
  assert.deepEqual(CHAIN, {
    rpcUrl: "https://rpc.mainnet.x1.xyz",
    agiMint: "7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER",
    x1xMint: "7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46",
    gameProgram: "BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4",
    tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    token2022Program: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    associatedTokenProgram: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
    memoProgram: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  });
});

test("reward PDAs and ATAs use exact proven seeds", () => {
  const accounts = deriveRewardAccounts({ web3, walletAddress: "wallet", agiTokenProgram: CHAIN.token2022Program });
  assert.match(accounts.statePda.toString(), /^pda:BtEd.*:state\|7SXm.*\|7z2P/);
  assert.match(accounts.sessionPda.toString(), /gunner_session\|pda:.*\|wallet$/);
  assert.match(accounts.agiAta.toString(), new RegExp(`wallet\\|${CHAIN.token2022Program}\\|${CHAIN.agiMint}`));
  assert.match(accounts.x1xAta.toString(), new RegExp(`wallet\\|${CHAIN.tokenProgram}\\|${CHAIN.x1xMint}`));
});

test("start session instruction has exact discriminator and account order/flags", () => {
  const accounts = deriveRewardAccounts({ web3, walletAddress: "wallet" });
  const tx = buildStartSessionTransaction({ web3, accounts, blockhash: "block" });
  assert.deepEqual([...tx.instructions[0].data], START_SESSION_DISCRIMINATOR);
  assert.deepEqual(tx.instructions[0].keys.map((key) => [pkText(key), key.isSigner, key.isWritable]), [
    [accounts.statePda.toString(), false, false],
    [accounts.sessionPda.toString(), false, true],
    ["wallet", true, true],
    ["system", false, false],
  ]);
  assert.equal(tx.feePayer.toString(), "wallet");
  assert.equal(tx.recentBlockhash, "block");
});

test("claim transaction is one atomic MoltWing memo, optional ATA, then exact claim", () => {
  const accounts = deriveRewardAccounts({ web3, walletAddress: "wallet", agiTokenProgram: CHAIN.token2022Program });
  const tx = buildClaimTransaction({ web3, accounts, level: 3, blockhash: "block", x1xAtaExists: false });
  assert.equal(tx.instructions.length, 3);
  assert.equal(tx.instructions[0].programId.toString(), CHAIN.memoProgram);
  assert.equal(new TextDecoder().decode(tx.instructions[0].data), "MoltWing Level 3 Clear\nBurn 300 AGI → Mint 3000 X1X\nDeflationary game rewards on X1 Blockchain");
  assert.equal(tx.instructions[1].programId.toString(), CHAIN.associatedTokenProgram);
  const claim = tx.instructions[2];
  assert.deepEqual(claim.keys.map((key) => [pkText(key), key.isSigner, key.isWritable]), [
    [accounts.statePda.toString(), false, true],
    [accounts.sessionPda.toString(), false, true],
    ["wallet", true, true],
    [CHAIN.agiMint, false, true],
    [accounts.agiAta.toString(), false, true],
    [CHAIN.x1xMint, false, true],
    [accounts.x1xAta.toString(), false, true],
    [CHAIN.token2022Program, false, false],
    ["system", false, false],
  ]);
  assert.deepEqual([...claim.data], [...buildClaimWaveData(3)]);
  assert.equal(buildClaimTransaction({ web3, accounts, level: 3, blockhash: "b", x1xAtaExists: true }).instructions.length, 2);

  const coreRun = buildClaimTransaction({
    web3,
    accounts,
    level: 1,
    blockhash: "core-run",
    x1xAtaExists: true,
    objective: { collected: 30, required: 30, available: 34 },
  });
  assert.equal(
    new TextDecoder().decode(coreRun.instructions[0].data),
    "MoltWing Level 1 Clear\nBurn 100 AGI → Mint 1000 X1X\nDeflationary game rewards on X1 Blockchain",
  );
});

test("30 collected cores affect high score only and never alter the normal mint memo", () => {
  const normal = "MoltWing Level 1 Clear\nBurn 100 AGI → Mint 1000 X1X\nDeflationary game rewards on X1 Blockchain";
  assert.equal(memoForLevel(1), normal);
  assert.equal(memoForLevel(1, { collected: 30, required: 30, available: 34 }), normal);
  assert.equal(memoForLevel(1, { collected: 29, required: 30, available: 34 }), normal);
  assert.doesNotMatch(memoForLevel(1), /MoltMan|perfect|bonus/i);
});

test("signature statuses distinguish confirmed, failed, and pending", () => {
  assert.equal(classifySignatureStatus({ confirmationStatus: "confirmed", err: null }).outcome, "confirmed");
  assert.equal(classifySignatureStatus({ confirmationStatus: "finalized", err: null }).outcome, "confirmed");
  assert.equal(classifySignatureStatus({ err: { InstructionError: [1, { Custom: 6008 }] } }, "sig").outcome, "retryable");
  assert.equal(classifySignatureStatus(null, "sig").outcome, "uncertain");
});

test("chain client construction performs no provider signing or RPC sending", () => {
  let signs = 0, sends = 0;
  new RewardChainClient({ web3, connection: { sendRawTransaction() { sends += 1; } }, provider: { signTransaction() { signs += 1; } } });
  assert.equal(signs, 0);
  assert.equal(sends, 0);
});

function fixedKeyBytes(key) {
  return key.toBuffer();
}
function mintAccount({ owner = CHAIN.token2022Program, decimals = 9, initialized = 1, length = 82 } = {}) {
  const data = new Uint8Array(length);
  if (length > 44) data[44] = decimals;
  if (length > 45) data[45] = initialized;
  return { owner: new FakePublicKey(owner), data };
}
function tokenAccount({ mint = CHAIN.agiMint, authority = "wallet", owner = CHAIN.token2022Program, tokens = 10_000, decimals = 9, state = 1, length = 165 } = {}) {
  const data = new Uint8Array(length);
  if (length >= 32) data.set(fixedKeyBytes(new FakePublicKey(mint)), 0);
  if (length >= 64) data.set(fixedKeyBytes(new FakePublicKey(authority)), 32);
  if (length >= 72) new DataView(data.buffer).setBigUint64(64, BigInt(tokens) * (10n ** BigInt(decimals)), true);
  if (length > 108) data[108] = state;
  return { owner: new FakePublicKey(owner), data };
}
function base58(bytes) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);
  let result = "";
  while (value) { result = alphabet[Number(value % 58n)] + result; value /= 58n; }
  for (const byte of bytes) { if (byte) break; result = `1${result}`; }
  return result || "1";
}
const SIGNATURE_BYTES = Uint8Array.from({ length: 64 }, (_, index) => index + 1);
const CANONICAL_SIGNATURE = base58(SIGNATURE_BYTES);

function amountAccount(tokens, decimals = 9) {
  const data = new Uint8Array(165);
  data.set(fixedKeyBytes(new FakePublicKey(CHAIN.agiMint)), 0);
  data.set(fixedKeyBytes(new FakePublicKey("wallet")), 32);
  new DataView(data.buffer).setBigUint64(64, BigInt(tokens) * (10n ** BigInt(decimals)), true);
  data[108] = 1;
  return { owner: new FakePublicKey(CHAIN.token2022Program), data };
}

function chainHarness({ statuses = [{ confirmationStatus: "confirmed", err: null }], rejectSign = false, sendError = null, rpcSignature = CANONICAL_SIGNATURE, signMutator = null, accountMutator = null, accountResponse = null, preparatoryMutator = null, onSend = null, balance = 2_000_000, fee = 5_000, rent = 1_000_000 } = {}) {
  const calls = { sign: 0, send: 0, balance: 0, fee: 0, rent: 0, status: 0 };
  const provider = {
    publicKey: new FakePublicKey("wallet"),
    async signTransaction(tx) {
      calls.sign += 1;
      if (rejectSign) throw new Error("User rejected request");
      tx.signatures = [{ publicKey: new FakePublicKey("wallet"), signature: SIGNATURE_BYTES }];
      return signMutator ? signMutator(tx) : tx;
    },
  };
  let accountReads = 0, preparatoryReads = 0;
  const prepared = (label) => preparatoryMutator?.(++preparatoryReads, label);
  const connection = {
    async getLatestBlockhash() { prepared("blockhash"); return { blockhash: "recent" }; },
    async getBalance() { calls.balance += 1; prepared("balance"); return balance; },
    async getFeeForMessage() { calls.fee += 1; prepared("fee"); return { value: fee }; },
    async getMinimumBalanceForRentExemption(size) {
      calls.rent += 1;
      prepared("rent");
      assert.equal(size, 165);
      return rent;
    },
    async getAccountInfo(key) {
      accountReads += 1;
      accountMutator?.(accountReads, key);
      const text = key.toString();
      const override = accountResponse?.(key, text, accountReads);
      prepared(`account:${text}`);
      if (override !== undefined) return override;
      if (text.includes("gunner_session")) return null;
      if (text === CHAIN.agiMint) return mintAccount();
      if (text.includes(CHAIN.agiMint)) return amountAccount(10_000);
      if (text.includes(CHAIN.x1xMint)) return null;
      return {};
    },
    async sendRawTransaction(raw) { calls.send += 1; onSend?.(raw); if (sendError) throw sendError; return rpcSignature; },
    async getSignatureStatuses() {
      const status = statuses[Math.min(calls.status, statuses.length - 1)];
      calls.status += 1;
      return { value: [status] };
    },
  };
  const phases = [];
  let state = { connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" };
  let currentProvider = provider;
  const client = new RewardChainClient({ web3, connection, provider, getProvider: () => currentProvider, getWalletState: () => state, onPhase: (phase) => phases.push(phase), sleep: async () => {}, maxPolls: statuses.length });
  return { client, calls, phases, provider, setState: (next) => { state = next; }, setProvider: (next) => { currentProvider = next; } };
}
const validWallet = { connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" };

test("only an explicit start call signs, submits, and confirms the session", async () => {
  const { client, calls, phases } = chainHarness();
  assert.deepEqual(calls, { sign: 0, send: 0, balance: 0, fee: 0, rent: 0, status: 0 });
  const result = await client.startSession(validWallet);
  assert.equal(result.outcome, "confirmed");
  assert.equal(result.sig, CANONICAL_SIGNATURE);
  assert.equal(calls.sign, 1);
  assert.equal(calls.send, 1);
  assert.deepEqual(phases, ["preparing", "signing", "signed", "submitted", "confirmed"]);
});

test("same-account provider key bytes from the MoltLab parent realm pass the pinned account check", async () => {
  const attempt = chainHarness();
  const localBytes = [...attempt.provider.publicKey.toBuffer()];
  const foreignBytes = runInNewContext("Uint8Array.from(bytes)", { bytes: localBytes });
  assert.equal(foreignBytes instanceof Uint8Array, false, "fixture must come from another realm");
  attempt.provider.publicKey = { toBuffer: () => foreignBytes };

  const result = await attempt.client.startSession(validWallet);
  assert.equal(result.outcome, "confirmed", JSON.stringify(result));
  assert.equal(attempt.calls.sign, 1);
  assert.equal(attempt.calls.send, 1);
});

test("X1 Wallet base64 signedTransaction envelope is parsed, verified, and submitted", async () => {
  const { client, calls, phases } = chainHarness({
    signMutator(tx) {
      return { signedTransaction: Buffer.from(tx.serialize()).toString("base64") };
    },
  });
  const result = await client.startSession(validWallet);
  assert.equal(result.outcome, "confirmed");
  assert.equal(result.sig, CANONICAL_SIGNATURE);
  assert.equal(calls.sign, 1);
  assert.equal(calls.send, 1);
  assert.deepEqual(phases, ["preparing", "signing", "signed", "submitted", "confirmed"]);
});

test("installed X1 Wallet wrapper bytes are parsed, verified, and submitted", async () => {
  const { client, calls, phases } = chainHarness({
    signMutator(tx) {
      const signedBytes = tx.serialize();
      return { serialize: () => signedBytes, _signedBytes: signedBytes };
    },
  });
  const result = await client.startSession(validWallet);
  assert.equal(result.outcome, "confirmed");
  assert.equal(result.sig, CANONICAL_SIGNATURE);
  assert.equal(calls.sign, 1);
  assert.equal(calls.send, 1);
  assert.deepEqual(phases, ["preparing", "signing", "signed", "submitted", "confirmed"]);
});

test("mobile Backpack foreign transaction reaches RewardChainClient as exact verified bytes", async () => {
  let submitted;
  const { client, calls, phases, provider, setProvider } = chainHarness({
    signMutator(tx) {
      const raw = tx.serialize();
      return Object.create(null, { serialize: { value: () => raw } });
    },
    onSend(raw) { submitted = new Uint8Array(raw); },
  });
  const state = { connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" };
  const root = {
    solanaWeb3: { PublicKey: FakePublicKey, Transaction: FakeTransaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: { getState: () => state, getProvider: () => provider },
  };
  installMobileWalletApiFacade({ root });
  const mobileProvider = root.__moltwingWallet.getProvider();
  client.provider = mobileProvider;
  setProvider(mobileProvider);
  const result = await client.startSession(validWallet);
  assert.equal(result.outcome, "confirmed", JSON.stringify(result));
  assert.deepEqual([...submitted], [1, 2, 3]);
  assert.equal(calls.sign, 1);
  assert.equal(calls.send, 1);
  assert.deepEqual(phases, ["preparing", "signing", "signed", "submitted", "confirmed"]);
});

test("mobile signer rejects a Symbol.toStringTag ArrayBuffer impostor without broadcast", async () => {
  const { client, calls, provider, setProvider } = chainHarness({
    signMutator() {
      return {
        0: 1,
        1: 2,
        2: 3,
        byteLength: 3,
        length: 3,
        [Symbol.toStringTag]: "ArrayBuffer",
      };
    },
  });
  const state = { connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" };
  const root = {
    solanaWeb3: { PublicKey: FakePublicKey, Transaction: FakeTransaction },
    innerWidth: 390,
    navigator: { maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    __moltwingWallet: { getState: () => state, getProvider: () => provider },
  };
  installMobileWalletApiFacade({ root });
  const mobileProvider = root.__moltwingWallet.getProvider();
  client.provider = mobileProvider;
  setProvider(mobileProvider);
  const result = await client.startSession(validWallet);
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /malformed signed transaction/i);
  assert.equal(calls.sign, 1);
  assert.equal(calls.send, 0);
});

test("an existing shared gunner session is reused without another signature", async () => {
  let signs = 0, sends = 0;
  const connection = {
    async getAccountInfo(key) {
      return key.toString().includes("gunner_session") ? { owner: new FakePublicKey(CHAIN.gameProgram), data: new Uint8Array([1]) } : null;
    },
    async getBalance() { throw new Error("existing session must not request gas"); },
    async getLatestBlockhash() { throw new Error("existing session must not build a transaction"); },
    async sendRawTransaction() { sends += 1; return "unexpected"; },
  };
  const provider = { async signTransaction() { signs += 1; return {}; } };
  const phases = [];
  const client = new RewardChainClient({ web3, connection, provider, onPhase: (phase) => phases.push(phase) });
  const result = await client.startSession(validWallet);
  assert.equal(result.outcome, "confirmed");
  assert.match(result.message, /existing.*session/i);
  assert.equal(result.sig, null);
  assert.equal(signs, 0);
  assert.equal(sends, 0);
  assert.deepEqual(phases, ["preparing", "confirmed"]);
});

test("wrong network, account, and disconnect all block RPC and signing", async () => {
  for (const wallet of [
    { ...validWallet, connected: false },
    { ...validWallet, address: "other" },
    { ...validWallet, network: "X1 Testnet" },
  ]) {
    const { client, calls } = chainHarness();
    const result = await client.startSession(wallet);
    assert.equal(result.ok, false);
    assert.equal(calls.balance, 0);
    assert.equal(calls.sign, 0);
    assert.equal(calls.send, 0);
  }
});

test("explicit claim checks gas and AGI before signing then confirms", async () => {
  const { client, calls, phases } = chainHarness();
  const result = await client.claim(validWallet, 2);
  assert.equal(result.outcome, "confirmed");
  assert.equal(result.sig, CANONICAL_SIGNATURE);
  assert.equal(calls.balance, 1);
  assert.equal(calls.sign, 1);
  assert.equal(calls.send, 1);
  assert.deepEqual(phases, ["preparing", "signing", "signed", "submitted", "confirmed"]);
});

test("claim checks the live fee plus missing X1X-account rent and blocks before wallet signing when XNT is short", async () => {
  const attempt = chainHarness({ balance: 1_004_999, fee: 5_000, rent: 1_000_000 });
  const result = await attempt.client.claim(validWallet, 1);
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /not enough XNT/i);
  assert.match(result.message, /no reward transaction was sent/i);
  assert.equal(result.sig, null);
  assert.equal(attempt.calls.balance, 1);
  assert.equal(attempt.calls.fee, 1);
  assert.equal(attempt.calls.rent, 1);
  assert.equal(attempt.calls.sign, 0);
  assert.equal(attempt.calls.send, 0);
});

test("wallet rejection is retryable but a submitted timeout preserves one signature", async () => {
  const rejected = chainHarness({ rejectSign: true });
  const retry = await rejected.client.claim(validWallet, 1);
  assert.equal(retry.outcome, "retryable");
  assert.equal(retry.sig, null);
  assert.equal(rejected.calls.send, 0);

  const pending = chainHarness({ statuses: [null, null] });
  const uncertain = await pending.client.claim(validWallet, 1);
  assert.equal(uncertain.outcome, "uncertain");
  assert.equal(uncertain.sig, CANONICAL_SIGNATURE);
  assert.equal(pending.calls.send, 1);
  const checked = await pending.client.reconcile(CANONICAL_SIGNATURE);
  assert.equal(checked.outcome, "uncertain");
  assert.equal(pending.calls.send, 1, "reconciliation never rebroadcasts");
});

test("custom 6008 from a submitted claim is a definite explicit retry", async () => {
  const { client, calls } = chainHarness({ statuses: [{ err: { InstructionError: [1, { Custom: 6008 }] } }] });
  const result = await client.claim(validWallet, 1);
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /no AGI was burned/i);
  assert.equal(calls.send, 1);
});

test("altered signed message and wrong or missing fee-payer signatures fail safely without broadcast and allow retry", async () => {
  const altered = chainHarness({ signMutator(tx) { tx.recentBlockhash = "altered"; return tx; } });
  assert.equal((await altered.client.startSession(validWallet)).outcome, "retryable");
  assert.equal(altered.calls.send, 0);
  for (const signatureEntry of [
    [],
    [{ publicKey: new FakePublicKey("other"), signature: SIGNATURE_BYTES }],
    [{ publicKey: new FakePublicKey("wallet"), signature: new Uint8Array(63) }],
  ]) {
    const attempt = chainHarness({ signMutator(tx) { tx.signatures = signatureEntry; return tx; } });
    assert.equal((await attempt.client.startSession(validWallet)).outcome, "retryable");
    assert.equal(attempt.calls.send, 0);
  }
});

test("derived fee-payer signature survives broadcast exceptions", async () => {
  const attempt = chainHarness({ sendError: new Error("transport dropped") });
  const result = await attempt.client.startSession(validWallet);
  assert.equal(result.outcome, "uncertain");
  assert.equal(result.sig, CANONICAL_SIGNATURE);
  assert.equal(attempt.calls.send, 1);
});

test("RPC signature mismatch is uncertain and never rebroadcasts", async () => {
  const attempt = chainHarness({ rpcSignature: "different-signature" });
  const result = await attempt.client.startSession(validWallet);
  assert.equal(result.outcome, "uncertain");
  assert.equal(result.sig, CANONICAL_SIGNATURE);
  assert.equal(attempt.calls.send, 1);
  await attempt.client.reconcile(result.sig);
  assert.equal(attempt.calls.send, 1);
});

test("provider, account, or network changing after any claim preparation await blocks signing", async () => {
  for (const change of ["provider", "account", "network"]) {
    for (let changedAfter = 1; changedAfter <= 7; changedAfter += 1) {
      let attempt;
      attempt = chainHarness({ preparatoryMutator(step) {
        if (step !== changedAfter) return;
        if (change === "provider") attempt.setProvider({ publicKey: new FakePublicKey("wallet") });
        if (change === "account") attempt.setState({ ...validWallet, address: "other" });
        if (change === "network") attempt.setState({ ...validWallet, network: "X1 Testnet" });
      } });
      const result = await attempt.client.claim(validWallet, 1);
      assert.equal(result.ok, false, `${change} after read ${changedAfter}`);
      assert.equal(attempt.calls.sign, 0, `${change} after read ${changedAfter}`);
      assert.equal(attempt.calls.send, 0, `${change} after read ${changedAfter}`);
    }
  }
});

test("AGI mint requires supported owner, base layout, initialized flag, and sane decimals", async () => {
  for (const mint of [
    mintAccount({ owner: "unsupported" }), mintAccount({ length: 81 }),
    mintAccount({ initialized: 0 }), mintAccount({ initialized: 2 }), mintAccount({ decimals: 19 }),
  ]) {
    const attempt = chainHarness({ accountResponse: (_key, text) => text === CHAIN.agiMint ? mint : undefined });
    assert.equal((await attempt.client.claim(validWallet, 1)).outcome, "retryable");
    assert.equal(attempt.calls.sign, 0);
  }
});

test("AGI token account validates exact owner, mint, authority, length, and state", async () => {
  for (const account of [
    tokenAccount({ owner: CHAIN.tokenProgram }), tokenAccount({ mint: CHAIN.x1xMint }),
    tokenAccount({ authority: "other" }), tokenAccount({ length: 164 }),
    tokenAccount({ state: 0 }), tokenAccount({ state: 2 }),
  ]) {
    const attempt = chainHarness({ accountResponse: (_key, text) => text.includes(CHAIN.agiMint) && text !== CHAIN.agiMint ? account : undefined });
    assert.equal((await attempt.client.claim(validWallet, 1)).outcome, "retryable");
    assert.equal(attempt.calls.sign, 0);
  }
});

test("malformed existing session and X1X ATA fail closed", async () => {
  for (const session of [
    { owner: new FakePublicKey("other"), data: new Uint8Array([1]) },
    { owner: new FakePublicKey(CHAIN.gameProgram), data: new Uint8Array() },
  ]) {
    const attempt = chainHarness({ accountResponse: (_key, text) => text.includes("gunner_session") ? session : undefined });
    assert.equal((await attempt.client.startSession(validWallet)).outcome, "retryable");
    assert.equal(attempt.calls.sign, 0);
  }
  for (const ata of [
    tokenAccount({ mint: CHAIN.x1xMint, owner: CHAIN.token2022Program }),
    tokenAccount({ mint: CHAIN.agiMint, owner: CHAIN.tokenProgram }),
    tokenAccount({ mint: CHAIN.x1xMint, owner: CHAIN.tokenProgram, authority: "other" }),
    tokenAccount({ mint: CHAIN.x1xMint, owner: CHAIN.tokenProgram, length: 164 }),
    tokenAccount({ mint: CHAIN.x1xMint, owner: CHAIN.tokenProgram, state: 2 }),
  ]) {
    const attempt = chainHarness({ accountResponse: (_key, text) => text.includes(CHAIN.x1xMint) ? ata : undefined });
    assert.equal((await attempt.client.claim(validWallet, 1)).outcome, "retryable");
    assert.equal(attempt.calls.sign, 0);
  }
});

test("confirmed status missing an own null err remains uncertain", () => {
  assert.equal(classifySignatureStatus({ confirmationStatus: "confirmed" }, "sig").outcome, "uncertain");
  assert.equal(classifySignatureStatus(Object.create({ err: null, confirmationStatus: "finalized" }), "sig").outcome, "uncertain");
});

test("level rewards exactly match MoltMan linear burn and mint rates", () => {
  assert.deepEqual(rewardForLevel(1), { level: 1, agi: 100, x1x: 1000 });
  assert.deepEqual(rewardForLevel(2), { level: 2, agi: 200, x1x: 2000 });
  assert.deepEqual(rewardForLevel(12), { level: 12, agi: 1200, x1x: 12000 });
  for (const invalid of [0, -1, 1.5, NaN, "2"])
    assert.throws(() => rewardForLevel(invalid), /positive integer/i);
});

test("claim instruction uses the proven claim_wave_gunner discriminator and u64 level", () => {
  assert.deepEqual(
    [...buildClaimWaveData(1)],
    [215, 35, 176, 137, 172, 176, 45, 228, 1, 0, 0, 0, 0, 0, 0, 0],
  );
  assert.deepEqual(
    [...buildClaimWaveData(258).slice(8)],
    [2, 1, 0, 0, 0, 0, 0, 0],
  );
});

test("signing requires a connected pinned wallet on X1 Mainnet", () => {
  assert.deepEqual(classifySigningContext({ connected: false }), {
    ok: false,
    code: "disconnected",
    message: "Reconnect the wallet that started this run",
  });
  assert.equal(
    classifySigningContext({
      connected: true,
      address: "RunWallet",
      runAddress: "OtherWallet",
      network: "X1 Mainnet",
    }).code,
    "account-changed",
  );
  assert.equal(
    classifySigningContext({
      connected: true,
      address: "RunWallet",
      runAddress: "RunWallet",
      network: "X1 Testnet",
    }).code,
    "wrong-network",
  );
  assert.deepEqual(
    classifySigningContext({
      connected: true,
      address: "RunWallet",
      runAddress: "RunWallet",
      network: "X1 Mainnet",
    }),
    { ok: true, address: "RunWallet" },
  );
  assert.equal(classifySigningContext({ connected: true, address: "RunWallet", runAddress: "RunWallet", network: "x1:mainnet" }).ok, true);
});

test("submitted errors remain uncertain and can only check the preserved transaction", () => {
  const result = classifyClaimException({
    phase: "submitted",
    error: new Error("RPC rejected status query"),
    sig: "preserved-signature",
  });
  assert.equal(result.outcome, "uncertain");
  assert.equal(result.sig, "preserved-signature");
  assert.equal(recoveryForResult(result), "check");
  assert.equal(operationForRecovery("check"), "reconcile");
});

test("pre-sign rejection permits only an explicit retry", () => {
  const result = classifyClaimException({
    phase: "signing",
    error: new Error("User rejected request"),
  });
  assert.equal(result.outcome, "retryable");
  assert.equal(result.sig, null);
  assert.equal(recoveryForResult(result), "retry");
  assert.equal(operationForRecovery("retry"), "submit");
});

test("wallet return without a verified signature is retryable because nothing was broadcast", () => {
  const result = classifyClaimException({
    phase: "signing",
    error: new Error("wallet returned no signature"),
  });
  assert.equal(result.outcome, "retryable");
  assert.equal(result.sig, null);
  assert.equal(recoveryForResult(result), "retry");
});

test("known reward timer failure is clear and explicitly retryable", () => {
  const result = onChainFailureResult(
    { InstructionError: [1, { Custom: 6008 }] },
    "failed-signature",
  );
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /play time|reward timer/i);
  assert.equal(result.sig, "failed-signature");
});

test("confirmed reward accounting settles exactly once", () => {
  const context = { settled: false };
  let updates = 0;
  assert.equal(settleConfirmedOnce(context, () => { updates += 1; }), true);
  assert.equal(settleConfirmedOnce(context, () => { updates += 1; }), false);
  assert.equal(updates, 1);
});

class FakeElement {
  constructor() { this.hidden = false; this.disabled = false; this.textContent = ""; this.href = ""; this.title = ""; this.listeners = {}; this.classList = { add() {}, remove() {} }; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
}
function uiHarness(result = { ok: true, outcome: "confirmed", message: "Transaction confirmed", sig: "claim-signature" }, options = {}) {
  const ids = ["reward-enable", "level-reward", "reward-preview", "reward-result", "reward-claim", "reward-bench", "next-level", "restart"];
  const elements = Object.fromEntries(ids.map((id) => [id, new FakeElement()]));
  const doc = {
    querySelector: (selector) => elements[selector.slice(1)] || null,
    addEventListener() {},
    fullscreenElement: options.fullscreen ? {} : null,
    async exitFullscreen() {
      options.onExitFullscreen?.();
      this.fullscreenElement = null;
    },
  };
  const root = new EventTarget();
  root.localStorage = options.storage || { getItem() { return null; }, setItem() {}, removeItem() {} };
  let claims = 0, starts = 0, reconciles = 0, latestClaimArgs = null;
  const state = { connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet", ...(options.state || {}) };
  const wallet = { getState: () => state, getProvider: () => ({}), pinRunAddress: () => "wallet", open() {} };
  const controller = new RewardController({
    doc, root, wallet,
    makeClient: () => ({
      async startSession() { starts += 1; return options.startResult || { ok: true, outcome: "confirmed", message: "Session confirmed", sig: "session-signature" }; },
      async claim(...args) { latestClaimArgs = args; claims += 1; return options.claimImpl ? options.claimImpl() : result; },
      async reconcile() { reconciles += 1; return result; },
    }),
  });
  return {
    controller,
    elements,
    doc,
    root,
    state,
    counts: () => ({ claims, starts, reconciles }),
    latestClaimArgs: () => latestClaimArgs,
  };
}

test("level clear is passive and renders the exact preview without signing", () => {
  const { controller, elements, counts } = uiHarness();
  controller.levelCleared({ level: 1, score: 42 });
  assert.equal(elements["reward-preview"].textContent, "Level 1: Burn 100 AGI → Mint 1,000 X1X");
  assert.equal(elements["next-level"].textContent, "SKIP REWARD · NEXT LEVEL");
  assert.deepEqual(counts(), { claims: 0, starts: 0, reconciles: 0 });
  assert.equal(rewardPreview(12), "Level 12: Burn 1,200 AGI → Mint 12,000 X1X");
});

test("unclaimed reward requires a second deliberate activation before skipping to the next level", () => {
  const { controller, elements } = uiHarness();
  controller.levelCleared({ level: 2, score: 99 });
  let firstStopped = false;
  const first = controller.captureNavigation({
    type: "click",
    target: elements["next-level"],
    preventDefault() { firstStopped = true; },
    stopImmediatePropagation() { firstStopped = true; },
  });
  assert.equal(first, true);
  assert.equal(firstStopped, true);
  assert.equal(elements["next-level"].textContent, "CONFIRM SKIP REWARD");

  let secondStopped = false;
  const second = controller.captureNavigation({
    type: "click",
    target: elements["next-level"],
    preventDefault() { secondStopped = true; },
    stopImmediatePropagation() { secondStopped = true; },
  });
  assert.equal(second, false);
  assert.equal(secondStopped, false);
});

test("inactive reward navigation cannot relabel the game-over Continue action", () => {
  const { controller, elements } = uiHarness();
  elements["level-reward"].hidden = true;
  elements["next-level"].textContent = "CONTINUE · 0.05 XNT";
  assert.equal(controller.dismissReward(), false);
  assert.equal(elements["next-level"].textContent, "CONTINUE · 0.05 XNT");
});

test("only explicit enable and claim actions invoke their chain operations", async () => {
  const { controller, counts } = uiHarness();
  assert.deepEqual(counts(), { claims: 0, starts: 0, reconciles: 0 });
  await controller.enable();
  assert.deepEqual(counts(), { claims: 0, starts: 1, reconciles: 0 });
  controller.levelCleared({ level: 2, score: 99 });
  assert.deepEqual(counts(), { claims: 0, starts: 1, reconciles: 0 });
  await controller.claim();
  assert.deepEqual(counts(), { claims: 1, starts: 1, reconciles: 0 });
});

test("reward enable returns its exact session result to the launch flow", async () => {
  const expected = { ok: false, outcome: "retryable", message: "X1 RPC unavailable", sig: null };
  const { controller } = uiHarness(undefined, { startResult: expected });
  assert.deepEqual(await controller.enable(), expected);
});

test("claim exits fullscreen before requesting wallet approval", async () => {
  const order = [];
  const harness = uiHarness(undefined, {
    fullscreen: true,
    onExitFullscreen: () => order.push("exit-fullscreen"),
    claimImpl: () => {
      order.push("wallet-claim");
      return { ok: true, outcome: "confirmed", message: "Transaction confirmed", sig: "claim-signature" };
    },
  });
  await harness.controller.enable();
  harness.controller.levelCleared({ level: 1, score: 99 });
  await harness.controller.claim();
  assert.deepEqual(order, ["exit-fullscreen", "wallet-claim"]);
  assert.equal(harness.doc.fullscreenElement, null);
});

test("qualifying level-clear objective reaches the signed normal reward claim", async () => {
  const harness = uiHarness();
  await harness.controller.enable();
  harness.controller.levelCleared({
    level: 1,
    score: 99,
    x1xCollected: 30,
    x1xRequired: 30,
    x1xAvailable: 34,
  });
  await harness.controller.claim();
  const [, level, objective] = harness.latestClaimArgs();
  assert.equal(level, 1);
  assert.deepEqual(objective, { collected: 30, required: 30, available: 34 });
});

test("confirmed qualifying normal reward publishes its exact bonus evidence", async () => {
  const harness = uiHarness();
  let detail = null;
  harness.root.addEventListener("moltwing:normal-reward-confirmed", (event) => { detail = event.detail; });
  await harness.controller.enable();
  harness.controller.levelCleared({
    level: 1,
    score: 99,
    x1xCollected: 30,
    x1xRequired: 30,
    x1xAvailable: 34,
  });
  await harness.controller.claim();
  assert.deepEqual(detail, {
    confirmed: true,
    x1xReceived: true,
    signature: "claim-signature",
    player: "wallet",
    level: 1,
  });
});

test("wallet connection remains read-only until explicit reward enable", async () => {
  const connected = uiHarness(undefined, { state: { connected: false, address: "", runAddress: "" } });
  Object.assign(connected.state, { connected: true, address: "wallet", runAddress: "", network: "X1 Mainnet" });
  const event = new Event("moltwing:wallet-state");
  event.detail = { ...connected.state };
  connected.root.dispatchEvent(event);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(connected.counts(), { claims: 0, starts: 0, reconciles: 0 });
  assert.equal(connected.controller.session.active, false);
  assert.equal(connected.elements["reward-enable"].hidden, false);
  await connected.controller.enable();
  assert.deepEqual(connected.counts(), { claims: 0, starts: 1, reconciles: 0 });
  assert.equal(connected.controller.session.active, true);
  assert.equal(connected.elements["reward-enable"].hidden, true);
});

test("uncertain session reconciles by signature while pre-broadcast failures allow retry", async () => {
  const uncertain = { ok: false, outcome: "uncertain", message: "pending", sig: "session-pending" };
  const withSignature = uiHarness(uncertain, { startResult: uncertain });
  await withSignature.controller.enable();
  assert.equal(withSignature.elements["reward-enable"].textContent, "CHECK SESSION TRANSACTION");
  await withSignature.controller.enable();
  assert.deepEqual(withSignature.counts(), { claims: 0, starts: 1, reconciles: 1 });

  const notSent = { ok: false, outcome: "retryable", message: "wallet returned no signature", sig: null };
  const retry = uiHarness(notSent, { startResult: notSent });
  await retry.controller.enable();
  assert.equal(retry.elements["reward-enable"].textContent, "TRY ENABLE REWARDS AGAIN");
  assert.equal(retry.elements["reward-enable"].disabled, false);
  await retry.controller.enable();
  assert.deepEqual(retry.counts(), { claims: 0, starts: 2, reconciles: 0 });
});

function memoryStorage(initial = null) {
  const values = new Map(initial ? [["moltwing-pending-reward-v1", JSON.stringify(initial)]] : []);
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
    read() { const value = values.get("moltwing-pending-reward-v1"); return value ? JSON.parse(value) : null; },
  };
}

test("legacy unresolved records without a transaction signature clear for a safe retry", () => {
  for (const initial of [
    { version: 1, kind: "session", signature: null, address: "wallet" },
    { version: 1, kind: "claim", signature: null, address: "wallet", level: 1, agi: 100, x1x: 1000 },
  ]) {
    const storage = memoryStorage(initial);
    const restored = uiHarness(undefined, { storage });
    assert.equal(restored.controller.pending, null);
    assert.equal(storage.read(), null);
  }
});

test("pending session and claim restore after reload as reconciliation-only", async () => {
  const sessionStorage = memoryStorage({ version: 1, kind: "session", signature: "session-pending", address: "wallet" });
  const session = uiHarness({ ok: false, outcome: "uncertain", message: "pending", sig: "session-pending" }, { storage: sessionStorage });
  assert.equal(session.elements["reward-enable"].textContent, "CHECK SESSION TRANSACTION");
  await session.controller.enable();
  assert.deepEqual(session.counts(), { claims: 0, starts: 0, reconciles: 1 });

  const claimStorage = memoryStorage({ version: 1, kind: "claim", signature: "claim-pending", address: "wallet", level: 3, agi: 300, x1x: 3000 });
  const claim = uiHarness({ ok: false, outcome: "uncertain", message: "pending", sig: "claim-pending" }, { storage: claimStorage });
  claim.controller.session = { active: true, address: "wallet", sig: null, recovery: null };
  claim.controller.levelCleared({ level: 3, score: 99 });
  assert.equal(claim.elements["reward-claim"].textContent, "CHECK TRANSACTION");
  await claim.controller.claim();
  assert.deepEqual(claim.counts(), { claims: 0, starts: 0, reconciles: 1 });
});

test("restored pending session stays pinned to its original account", async () => {
  const storage = memoryStorage({ version: 1, kind: "session", signature: "session-pending", address: "wallet" });
  const changed = uiHarness({ ok: true, outcome: "confirmed", message: "confirmed", sig: "session-pending" }, { storage, state: { address: "other-wallet", runAddress: "other-wallet" } });
  await changed.controller.enable();
  assert.deepEqual(changed.counts(), { claims: 0, starts: 0, reconciles: 0 });
  assert.match(changed.elements["reward-enable"].textContent, /SWITCH BACK/);
});

test("busy and uncertain attempts block next, restart, captured keys, and replacement level clears", async () => {
  let resolveClaim;
  const pending = new Promise((resolve) => { resolveClaim = resolve; });
  const harness = uiHarness(undefined, { claimImpl: () => pending });
  await harness.controller.enable();
  harness.controller.levelCleared({ level: 1, score: 10 });
  const inFlight = harness.controller.claim();
  harness.controller.levelCleared({ level: 2, score: 20 });
  assert.equal(harness.controller.claimContext.level, 1);
  for (const event of [
    { type: "click", target: harness.elements["next-level"] },
    { type: "click", target: harness.elements.restart },
    { type: "keydown", code: "Enter" }, { type: "keydown", code: "Space" }, { type: "keydown", code: "KeyR" },
  ]) {
    let stopped = false;
    harness.controller.captureNavigation({ ...event, preventDefault() { stopped = true; }, stopImmediatePropagation() { stopped = true; } });
    assert.equal(stopped, true);
  }
  resolveClaim({ ok: false, outcome: "uncertain", message: "pending", sig: "claim-pending" });
  await inFlight;
  assert.equal(harness.elements["next-level"].disabled, true);
  assert.equal(harness.elements.restart.disabled, true);
  harness.controller.levelCleared({ level: 2, score: 20 });
  assert.equal(harness.controller.claimContext.level, 1);
});

test("confirmed claim restores NEXT LEVEL and cannot account or submit twice", async () => {
  const { controller, elements, counts } = uiHarness();
  await controller.enable();
  controller.levelCleared({ level: 1, score: 10 });
  await controller.claim();
  await controller.claim();
  assert.equal(elements["next-level"].textContent, "NEXT LEVEL");
  assert.equal(elements["reward-claim"].textContent, "REWARD CLAIMED");
  assert.match(elements["reward-result"].textContent, /Burned 100 AGI.*Minted 1,000 X1X/);
  assert.equal(elements["reward-bench"].href, "https://x1bench.vercel.app/#claim-signature");
  assert.equal(counts().claims, 1);
});

test("reward shell is contained in level clear and mobile actions are 48px safe", () => {
  const html = read("index.html"), css = read("css/wallet.css");
  assert.match(html, /id="end"[\s\S]*id="level-reward"[\s\S]*class="end-actions"[\s\S]*id="next-level"/);
  assert.match(html, /id="reward-enable" type="button" hidden>ENABLE LEVEL REWARDS/);
  assert.doesNotMatch(html, /id="reward-notice"/);
  assert.match(html, /vendor\/solana-web3-1\.95\.2\.iife\.min\.js/);
  assert.match(css, /#reward-claim\{min-height:48px/);
  assert.match(css, /#wallet-open,#reward-enable\{[^}]*min-height:48px/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /#end\{[^}]*overflow-y:auto/);
  assert.match(css, /#end h1\{[^}]*font-size:clamp/);
  assert.match(css, /#end\{[^}]*padding:12px 5%\}/);
});

test("reward owns transaction construction without secrets or automatic retry", () => {
  const rewardSource = read("js/reward.js"), walletSource = read("js/wallet.js");
  assert.match(rewardSource, /new web3\.Transaction/);
  assert.doesNotMatch(walletSource, /new .*Transaction|signTransaction|sendRawTransaction/);
  for (const forbidden of ["secretKey", "fromSeed", "mnemonic", "signAllTransactions", "setInterval"])
    assert.equal(rewardSource.includes(forbidden), false, forbidden);
  assert.doesNotMatch(rewardSource, /sendRawTransaction[\s\S]{0,160}(retry|again)/i);
});

test("vendored web3 version, source, hash, and MIT license are recorded", () => {
  const provenance = read("vendor/README.md");
  const asset = fs.readFileSync(new URL("../vendor/solana-web3-1.95.2.iife.min.js", import.meta.url));
  assert.match(provenance, /@solana\/web3\.js/);
  assert.match(provenance, /1\.95\.2/);
  assert.match(provenance, /MIT/);
  assert.equal(crypto.createHash("sha256").update(asset).digest("hex"), "74667595af68bf2372fcd82fd2b655867f93c93678a9396261e03adbe832b803");
});
