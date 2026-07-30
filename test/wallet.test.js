import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import {
  WalletController,
  classifyWalletError,
  findProvider,
  normalizeAddress,
} from "../js/wallet.js";

const here = new URL("../", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, here), "utf8");
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function mockProvider(address = "X1Address111111") {
  const listeners = new Map();
  return {
    calls: 0,
    publicKey: { toBase58: () => address },
    connect() {
      this.calls += 1;
      return Promise.resolve({
        publicKey: this.publicKey,
        network: "X1 Testnet",
        chain: "x1:testnet",
      });
    },
    on(name, callback) {
      listeners.set(name, callback);
    },
    off(name) {
      listeners.delete(name);
    },
    emit(name, value) {
      listeners.get(name)?.(value);
    },
  };
}

test("X1 provider priority is dedicated names, then marked solana", () => {
  const candidates = { x1Wallet: {}, x1wallet: {}, x1: {}, solana: { isX1: true } };
  assert.equal(findProvider(candidates, "x1"), candidates.x1Wallet);
  delete candidates.x1Wallet;
  assert.equal(findProvider(candidates, "x1"), candidates.x1wallet);
  delete candidates.x1wallet;
  assert.equal(findProvider(candidates, "x1"), candidates.x1);
  delete candidates.x1;
  assert.equal(findProvider(candidates, "x1"), candidates.solana);
  assert.equal(findProvider({ solana: {} }, "x1"), null);
});

test("Backpack priority is dedicated, xNFT, then marked solana", () => {
  const candidates = { backpack: {}, xnft: { solana: {} }, solana: { isBackpack: true } };
  assert.equal(findProvider(candidates, "backpack"), candidates.backpack);
  delete candidates.backpack;
  assert.equal(findProvider(candidates, "backpack"), candidates.xnft.solana);
  delete candidates.xnft;
  assert.equal(findProvider(candidates, "backpack"), candidates.solana);
  assert.equal(findProvider({ solana: {} }, "backpack"), null);
});

test("address normalization safely handles supported result shapes", () => {
  assert.equal(normalizeAddress({ toBase58: () => "Base58Address" }), "Base58Address");
  assert.equal(normalizeAddress({ publicKey: { toString: () => "StringAddress" } }), "StringAddress");
  assert.equal(normalizeAddress({}), "");
  assert.equal(normalizeAddress(null), "");
});

test("explicit X1 connection returns read-only display state", async () => {
  const x1 = mockProvider();
  const controller = new WalletController({ root: { x1 }, retryDelay: 0 });
  const state = await controller.connect("x1");
  assert.deepEqual(
    { kind: state.kind, address: state.address, network: state.network, connected: state.connected },
    { kind: "x1", address: "X1Address111111", network: "X1 Testnet", connected: true },
  );
  assert.equal(x1.calls, 1);
});

test("explicit Backpack connection uses request fallback", async () => {
  const backpack = {
    publicKey: { toString: () => "BackpackAddress222" },
    request: async (value) => {
      assert.deepEqual(value, { method: "connect" });
      return { network: "X1 Mainnet" };
    },
  };
  const state = await new WalletController({ root: { backpack }, retryDelay: 0 }).connect("backpack");
  assert.equal(state.kind, "backpack");
  assert.equal(state.address, "BackpackAddress222");
  assert.equal(state.network, "X1 Mainnet");
});

test("controller initialization never initiates a connection", async () => {
  const x1 = mockProvider();
  new WalletController({ root: { x1 }, retryDelay: 0 });
  await tick();
  assert.equal(x1.calls, 0);
});

test("missing provider replaces approval copy with actionable guidance", async () => {
  const states = [];
  const controller = new WalletController({
    root: {},
    retryDelay: 0,
    onChange: (state) => states.push(state),
  });
  await assert.rejects(controller.connect("x1"), (error) => error.code === "provider-missing");
  assert.match(states.at(-1).error, /provider not detected/i);
  assert.match(states.at(-1).error, /wallet browser|extension/i);
});

test("account changes update address and null accounts clear it", async () => {
  const x1 = mockProvider();
  const controller = new WalletController({ root: { x1 }, retryDelay: 0 });
  await controller.connect("x1");
  x1.emit("accountChanged", { toString: () => "NewAddress333" });
  assert.equal(controller.snapshot().address, "NewAddress333");
  x1.emit("accountChanged", null);
  assert.equal(controller.snapshot().connected, false);
  assert.equal(controller.snapshot().address, "");
});

test("live X1 network change updates the persistent display state", async () => {
  const x1 = mockProvider();
  const controller = new WalletController({ root: { x1 }, retryDelay: 0 });
  await controller.connect("x1");
  x1.emit("network-changed", { network: "X1 Mainnet", chain: "x1:mainnet" });
  assert.equal(controller.snapshot().network, "X1 Mainnet");
});

test("disconnect clears stale account immediately", async () => {
  const x1 = mockProvider();
  const controller = new WalletController({ root: { x1 }, retryDelay: 0 });
  await controller.connect("x1");
  x1.emit("disconnect");
  assert.equal(controller.snapshot().address, "");
  assert.match(controller.snapshot().error, /disconnected/i);
});

test("run address stays pinned and changed account raises warning", async () => {
  const x1 = mockProvider("RunAddressAAAA");
  const controller = new WalletController({ root: { x1 }, retryDelay: 0 });
  await controller.connect("x1");
  controller.pinRunAddress();
  x1.emit("accountChanged", { toString: () => "OtherAddressBBBB" });
  const state = controller.snapshot();
  assert.equal(state.runAddress, "RunAddressAAAA");
  assert.equal(state.address, "OtherAddressBBBB");
  assert.match(state.warning, /switch back to the wallet that started this run/i);
});

test("wallet errors distinguish rejection and session failures", () => {
  assert.equal(classifyWalletError(new Error("User rejected request")), "rejected");
  assert.equal(classifyWalletError(new Error("Wallet locked")), "session");
  assert.equal(classifyWalletError(new Error("Site not connected")), "session");
  assert.equal(classifyWalletError(new Error("Something else")), "unknown");
});

test("launch requires a connected wallet and automatically establishes rewards", async () => {
  const module = await import("../js/wallet.js");
  assert.equal(typeof module.launchWithWallet, "function");
  let connected = false, ready = false, opened = 0, enabled = 0, launched = 0;
  const wallet = { getState: () => ({ connected }), open: () => { opened += 1; } };
  const rewards = { isReady: () => ready, async enable() { enabled += 1; ready = true; } };
  const onLaunch = async () => { launched += 1; };
  assert.equal(await module.launchWithWallet({ wallet, rewards, onLaunch }), false);
  assert.deepEqual({ opened, enabled, launched }, { opened: 1, enabled: 0, launched: 0 });
  connected = true;
  assert.equal(await module.launchWithWallet({ wallet, rewards, onLaunch }), true);
  assert.deepEqual({ opened, enabled, launched }, { opened: 1, enabled: 1, launched: 1 });
  ready = false;
  rewards.enable = async () => { enabled += 1; };
  assert.equal(await module.launchWithWallet({ wallet, rewards, onLaunch }), false);
  assert.equal(launched, 1, "rejected or unfinished reward approval must not launch");
});

test("connected launch surfaces the exact reward-session failure instead of generic approval copy", async () => {
  const { launchWithWallet } = await import("../js/wallet.js");
  const blocked = [];
  const wallet = { getState: () => ({ connected: true }) };
  const rewards = {
    isReady: () => false,
    async enable() {
      return { ok: false, outcome: "retryable", message: "Switch the connected wallet to X1 Mainnet" };
    },
  };
  const launched = await launchWithWallet({
    wallet,
    rewards,
    onLaunch: async () => assert.fail("blocked launch must not start gameplay"),
    onBlocked: (message) => blocked.push(message),
  });
  assert.equal(launched, false);
  assert.deepEqual(blocked, ["Switch the connected wallet to X1 Mainnet"]);
  assert.doesNotMatch(read("js/wallet.js"), /Approve level rewards in X1 Wallet before launch/i);
});

test("verified live desktop launch boundary remains locked", () => {
  const main = read("js/main.js");
  assert.doesNotMatch(main, /localPlaytestEnabled/);
  assert.match(main, /requireWallet:\s*!new URLSearchParams\(window\.location\.search\)\.has\("perfectCoreTest"\)/);
  assert.match(main, /requireRewards:\s*!new URLSearchParams\(window\.location\.search\)\.has\("perfectCoreTest"\)/);
});

test("static shell uses a compact required-wallet flow", () => {
  const html = read("index.html");
  assert.match(html, /id="wallet-dialog" role="dialog" aria-modal="true"/);
  assert.match(html, /data-wallet-kind="x1"/);
  assert.match(html, /data-wallet-kind="backpack"/);
  assert.doesNotMatch(html, /PLAY WITHOUT WALLET/);
  assert.match(html, /NOT NOW/);
  assert.match(html, /id="wallet-reward-state"/);
  assert.match(html, /id="wallet-status" role="status" aria-live="polite"/);
  assert.match(html, /id="wallet-session-alert" role="alert" hidden/);
  assert.match(html, /id="wallet-rail" aria-label="Wallet connection status"/);
  assert.match(html, /id="wallet-open" type="button">CONNECT WALLET/);
  const main = read("js/main.js"), reward = read("js/reward.js");
  assert.match(main, /from "\.\/wallet\.js\?v=desktop-launch-v2"/);
  assert.doesNotMatch(html, /<script[^>]+src="js\/wallet\.js/);
  assert.match(main, /launchWithWallet/);
  assert.match(main, /__moltwingReward/);
  assert.match(reward, /__moltwingReward/);
});

test("the persistent wallet rail says Wallet connected only for a real connected account", () => {
  const wallet = read("js/wallet.js");
  assert.match(
    wallet,
    /dockState\.textContent\s*=\s*state\.connected\s*\?\s*"Wallet connected"\s*:\s*"X1 WALLET"/,
  );
  assert.match(wallet, /status\.textContent\s*=\s*state\.error\s*\|\|\s*\(state\.connected\s*\?\s*"Wallet connected"/);
});

test("title screen centers the Diffuse Lab art without specimen-location copy", () => {
  const html = read("index.html"), main = read("js/main.js"), css = read("css/round6.css");
  const start = html.match(/<section id="start"[\s\S]*?<\/section>/)?.[0] || "";
  assert.match(html, /<title>MoltWing: Break the Fold<\/title>/);
  assert.match(start, /class="title-lab-art" aria-hidden="true"/);
  assert.doesNotMatch(start, /title-location|LOCATION \/\/ DIFFUSE LAB|CENTRAL AI SPECIMEN LAB/);
  assert.match(start, /<h1>MOLTWING<\/h1>/);
  assert.match(start, /<h2>BREAK THE FOLD<\/h2>/);
  assert.doesNotMatch(start, /title-bonus|Collect all 30 X1X cores/);
  assert.match(start, /id="launch"/);
  assert.doesNotMatch(start, /BREAK OUT OF THE FOLD|test-sound|title-best|reward-notice|upgrade-rule|class="help"|<p[ >]/);
  assert.match(css, /\.title-lab-art\{/);
  assert.doesNotMatch(css, /\.title-location/);
  assert.doesNotMatch(main, /querySelector\(["']#title-best["']\)/);
  assert.match(main, /startTitle/);
  assert.match(main, /pointerdown/);
  assert.match(main, /keydown/);
});

test("wallet CSS protects hidden state, safe areas, and mobile layout", () => {
  const css = read("css/wallet.css") + read("css/controls.css");
  assert.match(css, /\[hidden\]\{display:none!important\}/);
  assert.match(css, /env\(safe-area-inset-top\)/);
  assert.match(css, /min-height:48px/);
  assert.match(css, /#wallet-rail\{[^}]*position:fixed[^}]*top:[^}]*right:/);
  assert.match(css, /#wallet-dialog\{[^}]*place-items:start end/);
  assert.match(css, /\.wallet-chooser\{[^}]*width:min\(360px,100%\)/);
  assert.match(css, /\.control strong\{[^}]*font-size:clamp\(12px/);
  assert.match(css, /kbd\{[^}]*font-size:11px/);
  assert.match(css, /@media\(max-width:480px\),\(max-height:430px\)/);
});

test("wallet production source has no write, asset, or remote-ledger implementation", () => {
  const source = read("js/wallet.js");
  const forbidden = [
    "sign" + "Transaction",
    "sign" + "AllTransactions",
    "sign" + "AndSendTransaction",
    "send" + "Transaction",
    "send" + "RawTransaction",
    "Connection" + "(",
    "get" + "Balance",
    "token" + "Mint",
    "burn" + "(",
  ];
  for (const term of forbidden) assert.equal(source.includes(term), false, term);
});

test("gameplay core hashes remain locked", () => {
  const expected = {
    "js/main.js": "243712a644fee4598d3563ac23abc027f92cb446cdbbdb5cf45baa38e3eb170b",
    "js/logic.js": "c0b1f3b7be842a70c592f16e43ea8343e74efca11120d7e83f17f878810e97f2",
    "js/render.js": "dfb9af8473a74e3d32135aa768ac64e60e78915816b378e6d0fb050acc17c048",
    "js/dash.js": "82c1cd5d8ed6068938c36642f93f098ad9aa0da8dd2d7eb63740a057dad8b5b2",
    "js/frame-pacing.js": "98dfc28ac2098da052b1f438ae653c2073e8e5cec363bb6958114d0d2ad47aa0",
    "js/waves.js": "057101b91abb0a541908b1c9cd55b355a3bc4d179c8f4b16175a3129e3c3218e",
    "js/formations.js": "fb20c7a015618769770c4c18be0aafd2634417469ef4265950104a6dd9665d26",
  };
  for (const [path, hash] of Object.entries(expected)) {
    const source = path === "js/main.js"
      ? read(path).replace(/\s*window\.dispatchEvent\(new CustomEvent\("moltwing:level-cleared", \{[\s\S]*?\n\s*\}\)\),\n/, "\n")
      : read(path);
    assert.equal(crypto.createHash("sha256").update(source).digest("hex"), hash, path);
  }
});
