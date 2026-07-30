# MoltWing Pre-Vercel Readiness Implementation Plan

> **For Hermes:** Execute this plan task-by-task with TDD and independent review. Do not deploy to Vercel, deploy to X1 Mainnet, initialize/unpause the wrapper, provision secrets, sign transactions, burn AGI, or mint X1X until the relevant later approval gate is explicitly opened.

**Goal:** Finish and prove the controller-enabled MoltWing frontend, corrected perfect-core verifier, additive wrapper integration, production hosting boundary, and rollback package before creating any Vercel deployment.

**Architecture:** Keep the existing normal reward executable and claim unchanged. The first normal reward transaction carries the exact human-readable all-30-cores Memo when earned. A trusted server retrieves that finalized transaction by signature, validates the exact normal claim plus Memo, durably consumes the signature once, and issues a short-lived voucher. The separate wrapper verifies the voucher and performs the second unchanged reward CPI in a second explicit wallet transaction. The frontend remains additive and keeps keyboard, pointer, touch, mobile, and universal controller support.

**Tech Stack:** Browser JavaScript/Canvas, Node tests, Rust verifier, SQLite for local tests, production transactional database adapter for serverless hosting, X1/SVM RPC, separate SBF wrapper, Vercel protected preview.

---

## Current verified state

### Frontend: `/Users/numbers/moltwing-perfect-core-e2e`

- Universal browser controller support exists.
- `npm test`: 399 passed, 0 failed.
- `npm run check`: passed.
- Live synthetic standard and DirectInput controller checks passed with zero browser errors.
- Bonus chest UI exists only through the isolated `perfectCoreTest=1` callback path.
- Production bonus token submission is intentionally disconnected.
- Workspace has no Git repository.
- Vercel CLI is authenticated, but the workspace has no `.vercel/project.json` and no Vercel configuration.

### Wrapper/verifier: `/Users/numbers/moltwing-perfect-core-wrapper`

- Last committed checkpoint: `771209e bind perfect-core settlement to normal reward memo`.
- Working tree is dirty.
- Current verifier still constructs and parses the rejected `MWPC1;...` Memo.
- Finalized RPC retrieval and durable local issuance code exist.
- CLI test exists, but no executable target exists.
- Wrapper is not deployed, initialized, or unpaused on X1 Mainnet.

## Authoritative product rule

For Wave 1, the qualifying first transaction Memo is exactly:

```text
Wave 1 MoltWing beat, all 30 X1X cores collected
```

The second reward unlocks only when that successful finalized first normal reward transaction contains the exact required Memo and validates as the legitimate expected MoltWing reward claim. The first transaction signature/hash may be consumed only once. Legitimate play by a human, bot, or agent is allowed; forged, altered, failed, unrelated, or replayed transaction evidence is not.

---

## Phase 1 — Freeze and reconcile the two workspaces

### Task 1: Create fresh rollback checkpoints

**Objective:** Preserve the exact controller frontend and dirty verifier state before corrective work.

**Files:**
- Create: `/Users/numbers/moltwing-perfect-core-e2e/checkpoints/PRE-VERCEL-BASELINE.md`
- Create: `/Users/numbers/moltwing-perfect-core-wrapper/docs/PRE-VERCEL-BASELINE.md`

**Steps:**
1. Record source hashes, current tests, Git status where available, and no-side-effect status.
2. Archive both workspaces without `node_modules`, `target`, private keys, `.env`, databases, or existing archives.
3. Read back archive contents and SHA-256 values.
4. Confirm the existing reward executable, state, authorities, and protected sibling games remain unchanged.

**Gate:** Both current states can be restored byte-for-byte without credential material.

### Task 2: Build one requirements/identity matrix

**Objective:** Eliminate drift between frontend, verifier, wrapper, and documentation.

**Files:**
- Create: `/Users/numbers/moltwing-perfect-core-wrapper/docs/PRE-VERCEL-REQUIREMENTS.md`
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/docs/ARCHITECTURE.md`

**Matrix must pin:**
- exact Memo text per wave;
- normal reward program, state, player, session, mints, token programs, and account order;
- wrapper program and authority roles;
- normal transaction signature as retrieval/replay identity;
- 10,000-slot cooldown and 150-slot voucher expiry;
- separate normal and bonus AGI burn/X1X mint amounts;
- missing/different/unrelated/failed/unfinalized/replayed evidence outcomes;
- no anti-bot requirement.

**Gate:** No active document or test describes `MWPC1` as desired behavior.

---

## Phase 2 — Correct the finalized-first-transaction verifier

### Task 3: Replace machine-heavy Memo tests first

**Objective:** Express the exact human Memo rule in RED tests before implementation.

**Files:**
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/tests/settlement_attestation.rs`
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/tests/finalized_rpc.rs`
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/preflight/moltwing-e2e/tests/verifier_dual_sbf.rs`

**Required RED cases:**
- exact Wave 1 Memo plus exact successful normal claim succeeds;
- no Memo fails;
- different Memo fails;
- fewer-than-30 Memo fails;
- matching Memo on an unrelated transaction fails;
- failed metadata fails;
- non-finalized retrieval fails;
- wrong player/wave/accounts/program fails;
- reused first transaction signature fails or returns the original idempotent issuance without creating another claim.

**Focused command:**

```bash
cargo test -p moltwing-bonus-verifier --test settlement_attestation -- --test-threads=1
```

**Expected before implementation:** New exact-Memo cases fail for the intended reason.

### Task 4: Implement exact finalized transaction validation

**Objective:** Derive eligibility only from the retrieved finalized first transaction.

**Files:**
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/src/lib.rs`

**Implementation requirements:**
- remove active `MWPC1` construction/parsing;
- parse the plain UTF-8 SPL Memo instruction;
- generate the expected exact text from the verified wave;
- require exactly one canonical normal reward claim and the expected Memo in the approved transaction shape;
- derive player, wave, accounts, normal signature, and claim identity from RPC-returned bytes—not browser substitutions;
- bind one-time issuance to the finalized normal transaction signature;
- preserve expected-genesis and remote-HTTPS checks;
- preserve successful metadata and finalized commitment requirements.

**Gate:** All focused verifier tests pass and no active source path contains `MWPC1`.

### Task 5: Reassess and simplify attestation shape

**Objective:** Remove any Ed25519 settlement layer that no longer serves the corrected product model, or document why a remaining signature is required.

**Rules:**
- The player-facing Memo remains plain text.
- Machine data must not be reintroduced into the Memo.
- Browser-provided gameplay fields cannot substitute for finalized transaction validation.
- Voucher signing remains server-side and short-lived if required by the wrapper.

**Gate:** Architecture and code use one coherent proof model with no duplicate or contradictory settlement identity.

---

## Phase 3 — Make issuance production-safe before serverless hosting

### Task 6: Complete the fail-closed verifier executable

**Objective:** Turn the current library into an operable service/CLI boundary.

**Files:**
- Create: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/src/main.rs`
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/Cargo.toml`
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/tests/cli.rs`

**Required behavior:**
- fail closed when RPC URL, expected genesis, wrapper/program identities, verifier key path, or database configuration is absent;
- never print key material;
- accept only a normal transaction signature plus the minimal request identity needed to bind the caller;
- fetch and verify the transaction itself;
- return deterministic eligible/ineligible/already-issued responses;
- expose health/readiness without loading or displaying secrets.

**Focused command:**

```bash
cargo test -p moltwing-bonus-verifier --test cli -- --test-threads=1
```

**Expected:** Pass.

### Task 7: Replace production SQLite assumptions with a transactional adapter

**Objective:** Keep SQLite for local proof while preventing replay protection from depending on Vercel's ephemeral filesystem.

**Files:**
- Modify: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/src/lib.rs`
- Add adapter tests under: `/Users/numbers/moltwing-perfect-core-wrapper/services/moltwing-bonus-verifier/tests/`

**Requirements:**
- define a storage trait around issuance/consumption;
- retain bundled SQLite implementation for local tests;
- add a production transactional database implementation suitable for Vercel/serverless use;
- enforce a unique constraint on finalized normal transaction signature and canonical claim identity;
- make concurrent requests converge on one issuance;
- recover the same issuance after restart/retry;
- define backup, migration, retention, and rollback behavior.

**Gate:** Independent-connection and restart tests pass against the production adapter test environment; no production design relies on `/tmp` or local SQLite persistence.

### Task 8: Harden the verifier HTTP/API boundary

**Objective:** Prevent the private preview from becoming an open voucher-signing oracle.

**Requirements:**
- deployment protection and authenticated operator access;
- strict schema and signature length/encoding validation;
- trusted RPC/genesis pinning;
- request rate limits and bounded RPC timeouts;
- origin checks as defense-in-depth, not authentication;
- sanitized logs with no key, raw environment, or credential output;
- verifier key only in protected server-side secret storage;
- replay-safe idempotent responses;
- paused/disabled switch independent of frontend UI;
- explicit error distinction: ineligible, already used, RPC unavailable, unfinalized, malformed, and internal failure.

**Gate:** Adversarial API tests pass; no generic “sign arbitrary bytes” route exists.

---

## Phase 4 — Re-prove the wrapper and artifacts

### Task 9: Align wrapper replay keys with the corrected evidence model

**Objective:** Ensure the separate wrapper consumes the verifier-issued claim once while leaving the existing reward program untouched.

**Files:**
- Modify only if required: `/Users/numbers/moltwing-perfect-core-wrapper/programs/moltwing-perfect-core-wrapper/src/lib.rs`
- Update corresponding wrapper tests.

**Required proofs:**
- exact intended config/verifier authority;
- GGHX and Felix excluded;
- wrong player, wave, amounts, expiry, key ID, program, state, mints, or token program rejected;
- claim/signature replay rejected;
- downstream CPI failure rolls back receipt/index creation and token effects;
- preserved reward executable bytes and behavior unchanged.

### Task 10: Run exact dual-SBF and reproducible-build gates

**Commands:**

```bash
cargo fmt --all -- --check
cargo test -p moltwing-bonus-verifier -- --test-threads=1
cargo test --workspace -- --test-threads=1
```

Then run the exact dual-SBF preflight with both pinned `.so` files and a real wrapper instruction.

**Required evidence:**
- normal claim succeeds;
- finalized exact Memo is verified;
- one voucher is issued;
- wrapper CPI succeeds exactly once after cooldown;
- total economics equal two separate normal operations;
- replay and rollback vectors pass;
- complete signed legacy transactions remain `<= 1,232` bytes;
- wrapper artifact rebuilt byte-for-byte in a second keypair-safe build;
- source, lockfile, toolchain, wrapper `.so`, and preserved reward `.so` hashes recorded.

**Gate:** Clean full suite and reproducible artifact package.

---

## Phase 5 — Integrate the real frontend flow locally

### Task 11: Emit the exact first reward Memo

**Objective:** Make the normal reward transaction produce the exact human-readable Memo only when all 30 required cores were collected.

**Files:**
- Modify: `/Users/numbers/moltwing-perfect-core-e2e/js/reward.js`
- Modify tests under: `/Users/numbers/moltwing-perfect-core-e2e/test/`

**Required tests:**
- Wave 1 and all 30 cores emits exactly `Wave 1 MoltWing beat, all 30 X1X cores collected`;
- fewer cores emits a different truthful human Memo and cannot unlock bonus;
- normal reward instruction/accounts/economics remain unchanged;
- normal transaction remains within size limit.

### Task 12: Replace the injected bonus callback with a production adapter

**Objective:** Connect the chest state machine to the finalized verifier and separate wrapper transaction without auto-signing.

**Files likely to change/create:**
- Modify: `/Users/numbers/moltwing-perfect-core-e2e/js/perfect-core-local-ui.js` or split its reusable state machine.
- Create: `/Users/numbers/moltwing-perfect-core-e2e/js/perfect-core-bonus-client.js`
- Create/modify matching tests under: `/Users/numbers/moltwing-perfect-core-e2e/test/`
- Modify: `/Users/numbers/moltwing-perfect-core-e2e/index.html`

**Required sequence:**
1. Normal claim explicitly approved and submitted.
2. Preserve canonical normal signature immediately.
3. Reconcile until finalized success.
4. Send only that signature to the verifier boundary.
5. Unlock bonus only after exact verification and issuance.
6. Player explicitly clicks the bonus chest.
7. Build the separate wrapper transaction from server-issued canonical voucher.
8. User explicitly approves the second wallet transaction.
9. Preserve signature before broadcast/reconciliation.
10. Show `CLAIMED` only after confirmed success and output receipt/balance readback.

**Failure rules:**
- rejection/pre-submit failure returns to retryable ready;
- possibly submitted attempts become reconciliation-only;
- no automatic rebroadcast;
- normal reward remains valid if bonus is skipped or fails;
- reload restores pending normal/bonus state without duplicate claims.

### Task 13: Finish universal controller and physical-device diagnostics

**Objective:** Preserve the current universal controller work while making physical testing actionable.

**Requirements:**
- keep Gamepad API, DirectInput hat, multiple-controller, keyboard, pointer, touch, and mobile behavior additive;
- keep `window.__moltwingGamepad` read-only and sanitized;
- document MSI Center M manual Gamepad Mode, first-button browser activation, `joy.cpl`, and secure-context requirements;
- add a non-token-moving controller diagnostic route if the live game cannot be launched without wallet setup;
- verify pause/resume, disconnect/reconnect, and no duplicate keyboard/gamepad action.

**Gate:** Current and new controller tests pass without weakening the 399-test baseline.

---

## Phase 6 — Local integration, mobile, and recovery proof

### Task 14: Run the complete local browser matrix

**Required environments:**
- desktop Chrome/Edge-equivalent;
- exact MSI Claw viewport and standard Gamepad simulation;
- generic DirectInput simulation;
- short landscape mobile;
- portrait fallback;
- wallet provider mock;
- reload while normal confirmation is pending;
- reload while bonus confirmation is pending;
- wallet rejection, disconnect, account change, wrong network, and RPC timeout.

**Required evidence:**
- zero uncaught browser errors;
- no wallet prompt on page load or level completion;
- exact signature/submission counters;
- no false claimed state;
- controls remain visible and 48px-safe;
- active play, boss, level clear, chest locked/ready/opening, game over, Continue, and restart visually inspected;
- controller/mobile changes do not alter wallet or economics logic.

### Task 15: Run all frontend gates and refresh integrity locks

**Commands:**

```bash
npm test
npm run check
```

**Additional checks:**
- syntax and diff checks;
- source/served hash parity on a clean local HTTPS-equivalent preview;
- secret-like file and staged-content scan;
- no `.env`, keypair, database, credential, or connection string in artifacts;
- update integrity hashes only after reviewing every intentional source change.

**Gate:** Full frontend suite green with no weakened tests.

---

## Phase 7 — Independent review and release packet

### Task 16: Obtain independent security and compatibility review

**Review scope:**
- exact first Memo and finalized retrieval;
- transaction instruction/account shape;
- one-time durable consumption and concurrency;
- voucher canonical serialization and expiry;
- wrapper replay/rollback/CPI behavior;
- serverless database durability;
- API abuse and signing-oracle risk;
- frontend uncertain-transaction recovery;
- controller/mobile regression risk;
- secrets and deployment-role separation.

**Gate:** All high/critical findings fixed and re-tested; medium findings resolved or explicitly accepted.

### Task 17: Produce the pre-Vercel release packet

**Create:**
- architecture and trust-boundary document;
- source/artifact provenance with hashes;
- exact environment-variable **names only**, never values;
- database schema/migration/rollback package;
- Vercel route/build configuration proposal;
- deployment-protection and `noindex` plan;
- feature flags with bonus disabled by default;
- Mainnet program deployment packet with program ID, artifact hash/size, authorities, rent/fee estimates, commands, pause/unpause sequence, and abort conditions;
- incident rollback steps for frontend, verifier, database, and wrapper.

**Gate:** Another engineer can review the complete deployment without guessing and without access to private keys.

### Task 18: Create final clean checkpoints

**Wrapper repository:**
- inspect every changed/untracked file;
- stage only intended source/tests/docs;
- run final secret screening;
- create a local Git checkpoint;
- verify clean working tree.

**Frontend workspace:**
- create a checksum-backed archive because it has no Git metadata, or initialize a dedicated local repository only with explicit approval;
- verify archive restoration and hashes.

**Gate:** Both exact release candidates are immutable, restorable, and independently identified.

---

# Hard gate: Ready to create protected Vercel preview

Do **not** create or link a Vercel project until every item below is checked:

- [ ] Exact plain-English Memo rule implemented and tested
- [ ] `MWPC1` removed from active behavior
- [ ] Finalized first transaction independently retrieved and validated
- [ ] Signature/hash consumed once with transactional durable storage
- [ ] Verifier CLI/service fails closed
- [ ] No arbitrary signing endpoint
- [ ] Exact dual-SBF success, replay, and rollback proof passes
- [ ] Wrapper artifact reproducibly rebuilt and hashed
- [ ] Frontend production bonus adapter integrated behind a disabled feature flag
- [ ] Universal controller/mobile/wallet recovery matrix passes
- [ ] Full Rust and JavaScript suites green
- [ ] Zero browser errors in natural and transaction-state routes
- [ ] Independent security review complete
- [ ] Secrets/config/database/rollback plan complete
- [ ] Clean wrapper commit and frontend archive created
- [ ] No Mainnet write or token movement has occurred

## Actions that remain separately gated even after this plan

The following are **not** authorized by completing the pre-Vercel work:

1. Creating/linking the Vercel project and protected URL.
2. Provisioning production verifier/database secrets.
3. Deploying the wrapper to X1 Mainnet.
4. Initializing config or assigning live authorities.
5. Unpausing the wrapper/verifier.
6. Performing a real normal AGI burn/X1X mint.
7. Performing a real bonus AGI burn/X1X mint.
8. Removing deployment protection or announcing the URL publicly.

Each action requires its own explicit approval and readback verification.

## Recommended execution order

1. Phases 1–2: correct the Memo/finalized proof model.
2. Phase 3: production-safe verifier and durable issuance.
3. Phase 4: exact wrapper/runtime/reproducibility proof.
4. Phase 5: real local frontend integration and controller preservation.
5. Phase 6: complete browser/mobile/wallet recovery testing.
6. Phase 7: independent review and immutable release packet.
7. Stop and present the final pre-Vercel evidence for approval.
