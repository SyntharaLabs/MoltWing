# MoltWing Mobile Integration Status

Status: **deployed to production and byte-verified**

## Protected production baseline

- Public URL: `https://moltwing.vercel.app/`
- Current merged production: `dpl_GCw3VuKceWTM3dzyDtRW2U3YWTTm`
- Current immutable URL: `https://moltwing-n7ufd7xyn-edwin-botoxs-projects.vercel.app`
- Immediate rollback: `dpl_8o1a3B3G78Mt2oLZqArbHAZZp83u`
- Rollback immutable URL: `https://moltwing-h13u1ewfe-edwin-botoxs-projects.vercel.app`
- Durable baseline archive: `/Users/numbers/Desktop/MoltWing Working Production Baseline 2026-07-29_22-48-23`

## Local source

- Workspace: `/Users/numbers/MoltWing-Mobile-Integration-v6`
- Branch: `feature/rebase-mobile-onto-working-production`
- Mobile checkpoint base: `fb7ecee`
- Production-recovery merge: `82194f9`

## Merge result

Compared with the saved working production static tree:

- 223 working-production files retained.
- 7 files intentionally differ for mobile presentation/loading:
  - `css/controls.css`
  - `index.html`
  - `js/assets.js`
  - `js/audio.js`
  - `js/main.js`
  - `js/portrait-camera.js`
  - `js/render.js`
- 2 mobile-only modules added:
  - `js/mobile-launch-readiness.js`
  - `js/touch-controls.js`
- 0 production files missing.
- `js/wallet.js`, `js/reward.js`, `js/logic.js`, and `js/waves.js` are byte-identical to working production.

## Verification

- Full suite: 535/535 passed.
- Syntax checks: passed.
- Dependency audit: 0 vulnerabilities.
- Built static boundary: 225 files / 94,487,309 bytes.
- Framed identity domain: `moltwing-frontend-tree-v1`.
- Framed SHA-256: `a29f628315f8bb17c07d7053db29133871b586b19e0629b85b10a44aeaece027`.
- Desktop runtime: one wallet module, Launch opened wallet chooser, recovery control present, zero console errors.
- 390×844 runtime: portrait mode active, portrait HUD active, mobile camera crop active, touch deck contained, zero overflow.
- Production static verification: 225/225 files exact, 0 missing or mismatched.
- Production leaderboard: GET 200; invalid POST rejected with 400.
- Live desktop browser: Launch ready, one wallet module, leaderboard request healthy, zero console errors.
- No wallet signing, RPC submission, token transaction, or burn was initiated by the deployment process.

## Physical local QA — passed

User-confirmed on 2026-07-29:

- X1 Wallet loaded the latest mobile UI on the phone.
- Desktop loaded the working desktop presentation.
- Both device paths operated from the same merged local artifact.
- Local reward claims remained disabled by design.
- Local static-server leaderboard posting remained unavailable by design.

## Live reward claim — passed

- Signature: `2zEgzje1L9Z2kXG3HxNB8vwgGFRLyLDJ5oyhbNhAkEoni2oiEi6BvT1agoDT5WBJNEZfoJwuekiwymWks8riUL1p`
- Status: finalized, successful, slot `67960543`.
- Player: `CpLcbMwPj8bBLXWKBu3koYpTTbPY8r8Sbzafi1Uk3eK7`.
- Game instruction: `ClaimWaveGunner` through `BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4`.
- Level 1: explicit SPL burn of `100 AGI`; explicit SPL mint of `1,000 X1X`.
- Token-balance deltas independently match the decoded burn and mint.
- Transaction fee: `0.004 XNT`.

## Remaining gate

Separate explicit approval and scope for MoltLab integration.

Do not sign, submit, burn, or begin MoltLab integration without separate explicit user action or approval.
