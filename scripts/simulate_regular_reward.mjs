import fs from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import {
  CHAIN,
  buildClaimTransaction,
  buildStartSessionTransaction,
  deriveRewardAccounts,
} from "../js/reward.js";

const walletAddress = process.env.MOLTWING_SIM_WALLET;
if (!walletAddress) throw new Error("MOLTWING_SIM_WALLET is required");

const context = vm.createContext({
  console,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  ArrayBuffer,
  DataView,
  BigInt,
  crypto: webcrypto,
  fetch,
  setTimeout,
  clearTimeout,
});
context.globalThis = context;
vm.runInContext(fs.readFileSync(new URL("../vendor/solana-web3-1.95.2.iife.min.js", import.meta.url), "utf8"), context);
const web3 = context.solanaWeb3;
if (!web3?.Connection) throw new Error("Bundled Solana web3 runtime did not load");

const connection = new web3.Connection(CHAIN.rpcUrl, "confirmed");
const accounts = deriveRewardAccounts({ web3, walletAddress });
const [balance, sessionInfo, agiInfo, x1xInfo, latest] = await Promise.all([
  connection.getBalance(accounts.wallet, "confirmed"),
  connection.getAccountInfo(accounts.sessionPda, "confirmed"),
  connection.getAccountInfo(accounts.agiAta, "confirmed"),
  connection.getAccountInfo(accounts.x1xAta, "confirmed"),
  connection.getLatestBlockhash("confirmed"),
]);

const sessionTransaction = buildStartSessionTransaction({ web3, accounts, blockhash: latest.blockhash });
const claimTransaction = buildClaimTransaction({
  web3,
  accounts,
  level: 1,
  blockhash: latest.blockhash,
  x1xAtaExists: Boolean(x1xInfo),
  objective: { collected: 0, required: 30, available: 34 },
});

async function simulate(transaction) {
  const raw = transaction.serialize({ requireAllSignatures: false, verifySignatures: false });
  const response = await fetch(CHAIN.rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "simulateTransaction",
      params: [
        Buffer.from(raw).toString("base64"),
        { encoding: "base64", sigVerify: false, commitment: "confirmed" },
      ],
    }),
  });
  const payload = await response.json();
  if (!response.ok || payload.error)
    throw new Error(`RPC simulation failed: ${JSON.stringify(payload.error || payload)}`);
  return payload.result.value;
}

const actions = [];
if (!sessionInfo) {
  actions.push({ name: "start-reward-session", transaction: sessionTransaction });
  const combined = new web3.Transaction();
  combined.add(...sessionTransaction.instructions, ...claimTransaction.instructions);
  combined.feePayer = accounts.wallet;
  combined.recentBlockhash = latest.blockhash;
  actions.push({ name: "start-plus-regular-level-1-claim-probe", transaction: combined });
} else {
  actions.push({ name: "regular-level-1-claim", transaction: claimTransaction });
}

const simulations = [];
for (const action of actions) {
  const value = await simulate(action.transaction);
  simulations.push({
    action: action.name,
    instructionCount: action.transaction.instructions.length,
    error: value.err,
    logs: value.logs,
  });
}

console.log(JSON.stringify({
  rpc: CHAIN.rpcUrl,
  wallet: `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}`,
  xntLamports: balance,
  existingSession: Boolean(sessionInfo),
  agiAccountExists: Boolean(agiInfo),
  x1xAccountExists: Boolean(x1xInfo),
  simulations,
}, null, 2));
