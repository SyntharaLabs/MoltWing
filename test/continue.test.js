import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CONTINUE,
  continuePolicy,
  quoteContinue,
  deriveContinueAccounts,
  buildContinueTransaction,
  ContinueChainClient,
  ContinueController,
} from "../js/continue.js";

const labels = new Map();
class FakePublicKey {
  constructor(value) { this.value = String(value); }
  toString() { return this.value; }
  toBase58() { return this.value; }
  toBuffer() {
    const source = new TextEncoder().encode(this.value), bytes = new Uint8Array(32);
    for (let i = 0; i < source.length; i += 1) bytes[i % 32] ^= source[i];
    labels.set(Buffer.from(bytes).toString("hex"), this.value);
    return bytes;
  }
  static findProgramAddressSync(seeds, program) {
    const names = seeds.map((seed) => labels.get(Buffer.from(seed).toString("hex")) || new TextDecoder().decode(seed));
    return [new FakePublicKey(`pda:${program}:${names.join("|")}`), 255];
  }
}
class FakeInstruction { constructor(value) { Object.assign(this, value); } }
class FakeTransaction {
  constructor() { this.instructions = []; }
  add(...items) { this.instructions.push(...items); return this; }
  compileMessage() { return { recentBlockhash: this.recentBlockhash, instructionCount: this.instructions.length }; }
}
class FakeVersionedTransaction { constructor(message) { this.message = message; } }
const web3 = {
  PublicKey: FakePublicKey,
  TransactionInstruction: FakeInstruction,
  Transaction: FakeTransaction,
  VersionedTransaction: FakeVersionedTransaction,
};
const key = (entry) => entry.pubkey.toString();

 test("Level 1 retry is free while Level 2 and later use the fixed paid continue", () => {
  assert.deepEqual(continuePolicy(1), { level: 1, kind: "free", xntLamports: 0n, gasBufferLamports: 0n });
  assert.deepEqual(continuePolicy(2), { level: 2, kind: "paid", xntLamports: 50_000_000n, gasBufferLamports: 5_000_000n });
  assert.deepEqual(continuePolicy(20), { level: 20, kind: "paid", xntLamports: 50_000_000n, gasBufferLamports: 5_000_000n });
  assert.throws(() => continuePolicy(0), /positive integer/i);
});

test("Continue constants exactly pin MoltMan's proven XDEX path", () => {
  assert.deepEqual(CONTINUE, {
    xntLamports: 50_000_000n,
    gasBufferLamports: 5_000_000n,
    feeBps: 25n,
    slippageBps: 500n,
    xdexProgram: "sEsYH97wqmfnkzHedjNcw3zyJdPvUmsa9AixhS4b4fN",
    pool: "4sn8oCQWPikDxBkyRdd1S6bJ24oYjGF16aR7ZqCSXy4v",
    amm: "2eFPWosizV6nSAGeSvi5tRgXLoqhjnSesra23ALA248c",
    xntVault: "FSxoLLMasBzDnqPDU7VzKXDmfp34cKJxXQsoXQEvwECf",
    agiVault: "ELG1JmpJETYxZCwFBesCrpJDukfrMmND3gKtVnsKtMgi",
    observation: "CHobHjvibk3Tja3MfWEkVdzbJg8pDxFqh8qJ7WSUUXM4",
    wxntMint: "So11111111111111111111111111111111111111112",
  });
});

test("Continue quote applies XDEX fee then five-percent minimum output protection", () => {
  assert.deepEqual(quoteContinue({ reserveIn: 2_844_453_778_687n, reserveOut: 43_641_547_458_796_085n }), {
    amountIn: 50_000_000n,
    amountInAfterFee: 49_875_000n,
    expectedOut: 765_202_806_713n,
    minOut: 726_942_666_377n,
  });
  assert.throws(() => quoteContinue({ reserveIn: 0n, reserveOut: 1n }), /reserves/i);
});

test("Continue accounts derive the wallet ATAs and the pinned XDEX authority", () => {
  const a = deriveContinueAccounts({ web3, walletAddress: "wallet", agiMint: "agi" });
  assert.match(a.authority.toString(), /^pda:sEsY.*:vault_and_lp_mint_auth_seed$/);
  assert.match(a.wxntAta.toString(), /wallet\|Tokenkeg.*\|So111/);
  assert.match(a.agiAta.toString(), /wallet\|Tokenkeg.*\|agi/);
});

test("paid Continue is one atomic memo, ATA, wrap, swap, and burn transaction", () => {
  const accounts = deriveContinueAccounts({ web3, walletAddress: "wallet", agiMint: "agi" });
  const tx = buildContinueTransaction({ web3, accounts, level: 2, blockhash: "block", minOut: 726_942_666_377n, wxntAtaExists: false, agiAtaExists: false });
  assert.equal(tx.instructions.length, 7);
  assert.equal(new TextDecoder().decode(tx.instructions[0].data), "MoltWing Continue Level 2\nBuy & burn 0.05 XNT of AGI\nX1 Blockchain");
  assert.equal(tx.instructions[1].programId.toString(), accounts.associatedTokenProgram.toString());
  assert.equal(tx.instructions[2].programId.toString(), accounts.associatedTokenProgram.toString());
  const wrap = tx.instructions[3], sync = tx.instructions[4], swap = tx.instructions[5], burn = tx.instructions[6];
  assert.equal(new DataView(wrap.data.buffer).getUint32(0, true), 2);
  assert.equal(new DataView(wrap.data.buffer).getBigUint64(4, true), 50_000_000n);
  assert.deepEqual([...sync.data], [17]);
  assert.deepEqual([...swap.data.subarray(0, 8)], [143,190,90,218,196,30,51,222]);
  assert.equal(new DataView(swap.data.buffer).getBigUint64(8, true), 50_000_000n);
  assert.equal(new DataView(swap.data.buffer).getBigUint64(16, true), 726_942_666_377n);
  assert.deepEqual(swap.keys.map(key), ["wallet", accounts.authority.toString(), CONTINUE.amm, CONTINUE.pool, accounts.wxntAta.toString(), accounts.agiAta.toString(), CONTINUE.xntVault, CONTINUE.agiVault, accounts.tokenProgram.toString(), accounts.tokenProgram.toString(), CONTINUE.wxntMint, "agi", CONTINUE.observation]);
  assert.equal(burn.data[0], 8);
  assert.equal(new DataView(burn.data.buffer).getBigUint64(1, true), 726_942_666_377n);
  assert.equal(tx.feePayer.toString(), "wallet");
  assert.equal(tx.recentBlockhash, "block");
});

test("existing token accounts omit only ATA creation while preserving atomic swap and burn", () => {
  const accounts = deriveContinueAccounts({ web3, walletAddress: "wallet", agiMint: "agi" });
  const tx = buildContinueTransaction({ web3, accounts, level: 7, blockhash: "block", minOut: 1n, wxntAtaExists: true, agiAtaExists: true });
  assert.equal(tx.instructions.length, 5);
  assert.equal(tx.instructions.at(-1).data[0], 8);
});

function account(owner, data = new Uint8Array([1]), extra = {}) {
  return { owner: new FakePublicKey(owner), data, ...extra };
}
function mintAccount(mintOwner) {
  const data = new Uint8Array(82); data[44] = 9; data[45] = 1;
  return account(mintOwner, data);
}
function tokenAccount(mint, authority, amount) {
  const data = new Uint8Array(165);
  data.set(new FakePublicKey(mint).toBuffer(), 0);
  data.set(authority.toBuffer(), 32);
  new DataView(data.buffer).setBigUint64(64, amount, true);
  data[108] = 1;
  return account("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data);
}
function validContinueFixture(balance = 55_000_000) {
  const accounts = deriveContinueAccounts({ web3, walletAddress: "wallet" });
  const infos = new Map([
    [accounts.xdexProgram.toString(), account("loader", new Uint8Array([1]), { executable: true })],
    [accounts.pool.toString(), account(CONTINUE.xdexProgram)],
    [accounts.amm.toString(), account(CONTINUE.xdexProgram)],
    [accounts.observation.toString(), account(CONTINUE.xdexProgram)],
    [accounts.wxntMint.toString(), mintAccount(accounts.tokenProgram.toString())],
    [accounts.agiMint.toString(), mintAccount(accounts.tokenProgram.toString())],
    [accounts.xntVault.toString(), tokenAccount(accounts.wxntMint.toString(), accounts.authority, 2_844_453_778_687n)],
    [accounts.agiVault.toString(), tokenAccount(accounts.agiMint.toString(), accounts.authority, 43_641_547_458_796_085n)],
    [accounts.wxntAta.toString(), null],
    [accounts.agiAta.toString(), null],
  ]);
  const submitted = [];
  const submitter = {
    async submit(tx, state, identity) { submitted.push({ tx, state, identity }); return { ok: true, outcome: "confirmed", sig: "sig" }; },
    async reconcile(sig) { return { ok: false, outcome: "uncertain", sig }; },
  };
  const simulations = [];
  const blockhashCommitments = [];
  const connection = {
    async getBalance() { return balance; },
    async getAccountInfo(key) { return infos.get(key.toString()); },
    async getLatestBlockhash(commitment) { blockhashCommitments.push(commitment); return { blockhash: "recent", lastValidBlockHeight: 321 }; },
    async simulateTransaction(tx, options) { simulations.push({ tx, options }); return { value: { err: null, logs: ["ok"] } }; },
  };
  return { accounts, infos, submitted, simulations, blockhashCommitments, submitter, connection };
}

test("paid Continue validates XDEX accounts and balance before one hardened submission", async () => {
  const fixture = validContinueFixture();
  const client = new ContinueChainClient({ web3, connection: fixture.connection, submitter: fixture.submitter });
  const state = { connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" };
  const result = await client.continue(state, 2);
  assert.equal(result.outcome, "confirmed");
  assert.equal(fixture.submitted.length, 1);
  assert.equal(fixture.simulations.length, 1);
  assert.ok(fixture.simulations[0].tx instanceof web3.VersionedTransaction);
  assert.equal(fixture.simulations[0].tx.message.recentBlockhash, "recent");
  assert.equal(fixture.simulations[0].options.sigVerify, false);
  assert.ok(fixture.submitted[0].tx instanceof web3.Transaction);
  assert.deepEqual(fixture.submitted[0].identity, {
    kind: "continue", address: "wallet", level: 2,
    xntLamports: "50000000", minOut: "726942666377",
    reserveIn: "2844453778687", reserveOut: "43641547458796085",
    expectedOut: "765202806713", blockhash: "recent", lastValidBlockHeight: 321,
    route: `${CONTINUE.xdexProgram}:${CONTINUE.pool}:${CONTINUE.xntVault}:${CONTINUE.agiVault}`,
  });
  assert.equal(fixture.submitted[0].tx.instructions.length, 7);
});

test("paid Continue fetches the blockhash at the same confirmed commitment used for simulation", async () => {
  const fixture = validContinueFixture();
  const client = new ContinueChainClient({ web3, connection: fixture.connection, submitter: fixture.submitter });
  const result = await client.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 2);
  assert.equal(result.outcome, "confirmed");
  assert.deepEqual(fixture.blockhashCommitments, ["confirmed"]);
  assert.equal(fixture.simulations.length, 1);
  assert.equal(fixture.simulations[0].options.commitment, "confirmed");
  assert.equal(fixture.simulations[0].options.replaceRecentBlockhash, false);
  assert.equal(fixture.submitted.length, 1);
});

test("paid Continue fails before signing when XNT is below cost plus gas buffer", async () => {
  const fixture = validContinueFixture(54_999_999);
  const client = new ContinueChainClient({ web3, connection: fixture.connection, submitter: fixture.submitter });
  const result = await client.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 2);
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /0\.055 XNT/);
  assert.equal(fixture.submitted.length, 0);
});

test("paid Continue rejects substituted XDEX vaults before signing", async () => {
  const fixture = validContinueFixture();
  fixture.infos.set(fixture.accounts.agiVault.toString(), tokenAccount("wrong-mint", fixture.accounts.authority, 10n));
  const client = new ContinueChainClient({ web3, connection: fixture.connection, submitter: fixture.submitter });
  const result = await client.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 2);
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /AGI vault mint/i);
  assert.equal(fixture.submitted.length, 0);
});

test("simulation failure never reaches wallet signing or gameplay entitlement", async () => {
  const fixture = validContinueFixture();
  fixture.connection.simulateTransaction = async () => ({ value: { err: { InstructionError: [5, "Custom"] }, logs: ["failed"] } });
  const client = new ContinueChainClient({ web3, connection: fixture.connection, submitter: fixture.submitter });
  const result = await client.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 2);
  assert.equal(result.outcome, "retryable");
  assert.match(result.message, /simulation/i);
  assert.equal(fixture.submitted.length, 0);
});

test("paid Continue exits fullscreen before a new wallet submission", async () => {
  const events = [];
  const chain = {
    async continue() { events.push("submit"); return { ok: true, outcome: "confirmed", sig: "sig" }; },
    async reconcile() { throw new Error("not expected"); },
  };
  const controller = new ContinueController({
    chain,
    storage: null,
    beforeWalletApproval: async () => {
      events.push("exit-start");
      await Promise.resolve();
      events.push("exit-complete");
    },
  });
  const result = await controller.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 2);
  assert.equal(result.outcome, "confirmed");
  assert.deepEqual(events, ["exit-start", "exit-complete", "submit"]);
});

test("paid Continue fails closed when fullscreen exit cannot complete", async () => {
  let submissions = 0;
  const controller = new ContinueController({
    chain: {
      async continue() { submissions += 1; return { ok: true, outcome: "confirmed", sig: "unexpected" }; },
      async reconcile() { throw new Error("not expected"); },
    },
    storage: null,
    beforeWalletApproval: async () => { throw new Error("Exit full screen before approving the wallet transaction"); },
  });
  await assert.rejects(
    controller.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 2),
    /Exit full screen before approving/i,
  );
  assert.equal(submissions, 0);
  assert.equal(controller.busy, false);
});

test("Continue controller never rebroadcasts an uncertain signed attempt", async () => {
  let submits = 0, reconciles = 0, continued = 0;
  const storage = new Map([["moltwing:continue:v1", JSON.stringify({ kind: "continue", address: "wallet", level: 3, signature: "existing" })]]);
  const store = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const chain = {
    async continue() { submits += 1; return { ok: true, outcome: "confirmed", sig: "new" }; },
    async reconcile(sig) { reconciles += 1; return { ok: false, outcome: "uncertain", sig }; },
  };
  const controller = new ContinueController({ chain, storage: store, onContinued: () => { continued += 1; } });
  const result = await controller.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 3);
  assert.equal(result.outcome, "uncertain");
  assert.equal(reconciles, 1);
  assert.equal(submits, 0);
  assert.equal(continued, 0);
});

test("uncertain fallback preserves the hardened signer quote and expiry identity", async () => {
  const storage = new Map();
  const store = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  let controller;
  const rich = { kind: "continue", address: "wallet", level: 3, signature: "existing", blockhash: "recent", lastValidBlockHeight: 321, minOut: "42", route: "pinned-route" };
  const chain = { async continue() { controller.preserve(rich); return { ok: false, outcome: "uncertain", sig: "existing" }; } };
  controller = new ContinueController({ chain, storage: store });
  await controller.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 3);
  assert.deepEqual(controller.pending(), rich);
});

test("a mismatched pending Continue remains blocked but releases busy controls", async () => {
  const storage = new Map([["moltwing:continue:v1", JSON.stringify({ kind: "continue", address: "other", level: 4, signature: "existing" })]]);
  const store = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const changes = [];
  const controller = new ContinueController({ chain: { async continue() { throw new Error("must not submit"); } }, storage: store, onChange: change => changes.push(change) });
  const result = await controller.continue({ connected: true, address: "wallet", runAddress: "wallet", network: "X1 Mainnet" }, 3);
  assert.equal(result.outcome, "uncertain");
  assert.equal(changes.at(-1).busy, false);
  assert.equal(controller.busy, false);
});

test("successful next-level loading releases the shared result button before Paid Continue reuses it", () => {
  const main = fs.readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  const success = main.slice(
    main.indexOf('nextButton.textContent = "NEXT LEVEL";'),
    main.indexOf("nextLevelLoading = false;", main.indexOf('nextButton.textContent = "NEXT LEVEL";')),
  );
  assert.match(success, /nextButton\.disabled = false;/);
});

test("production preserves the Paid Continue fix while requesting the mobile boss HUD", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /js\/main\.js\?v=paid-continue-button-v8-mobile-boss-health-v15/);
});

test("production wallet disclosure names separate token approvals without confusing pre-launch copy", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /Launch may request a wallet signature to establish level rewards/i);
  assert.match(html, /Reward claims and paid Continues each require their own explicit wallet approval/i);
  assert.doesNotMatch(html, /bonus rewards/i);
  assert.doesNotMatch(html, /isolated local simulation/i);
  assert.doesNotMatch(html, /Token-moving reward and paid-continue modules are disabled/i);
});

test("isolated simulation preserves the Continue UI shell but loads no paid module", () => {
  const root = new URL("../", import.meta.url);
  const html = fs.readFileSync(new URL("index.html", root), "utf8");
  const main = fs.readFileSync(new URL("js/main.js", root), "utf8");
  const css = fs.readFileSync(new URL("css/wallet.css", root), "utf8");
  assert.match(html, /id="continue-purchase"/);
  assert.match(html, /id="continue-status"/);
  assert.match(html, /id="continue-bench"/);
  assert.match(html, /0\.05 XNT[^<]*AGI[^<]*BURN/i);
  assert.doesNotMatch(html, /js\/continue\.js/);
  assert.match(main, /purchaseCurrentLevelContinue/);
  assert.match(main, /__moltwingContinue\?\.present\(e\.progression\.level\)/);
  assert.match(main, /__moltwingContinue\?\.isBusy\(\)/);
  assert.match(main, /s === "gameover2"/);
  assert.match(css, /#continue-purchase/);
});
