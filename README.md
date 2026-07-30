# MoltWing Alpha 5.0

GitHub-ready source for the next `https://moltwing.vercel.app` release.

## Provenance

Alpha 5.0 was reconstructed from the current live deployment, then changed only for the approved release scope:

1. Approximately 20% fewer enemy and boss volleys through cadence/pressure only.
2. Collecting at least 30 of 34 X1X cores applies a 10x multiplier to that wave's earned score.
3. Highest score retained per full connected-wallet address.
4. Duplicate pale-cyan DOM mouse reticle removed; the in-canvas aim reticle remains.
5. Production launch always requires X1 wallet and reward approval; the old public `perfectCoreTest` query bypass is removed.

Existing regular reward/burn behavior and all unrelated gameplay remain unchanged. Of the 223 packaged static files, 220 are byte-identical to the current live deployment. The three changed static files are `js/waves.js`, `js/main.js`, and `css/mouse-reticle.css`. The leaderboard API is the separate new serverless source at `api/leaderboard.js`.

## Local verification

Requirements: Node.js 18+ and Python 3.

```bash
npm ci
npm test
npm run check
npm start
```

Local server: `http://localhost:4173`

The verified Alpha 5.0 test result at export was 510/510 passing.

## GitHub and Vercel

This folder is the repository root. Upload its contents directly to GitHub; do not select a nested frontend directory.

`vercel.json` defines:

- build command: `python3 build-vercel-static.py`
- static output: `.vercel-static`
- serverless API: `api/leaderboard.js`

Before testing the address leaderboard on a Vercel Preview deployment, configure a durable Vercel/Upstash Redis REST store using these environment-variable names (values are never committed):

```text
MOLTWING_LEADERBOARD_REST_URL
MOLTWING_LEADERBOARD_REST_TOKEN
```

The API also accepts Vercel KV or Upstash aliases already defined in `api/leaderboard.js`. Without a configured store, `/api/leaderboard` intentionally fails closed with HTTP 503; the static game still builds.

Recommended release flow:

1. Upload this folder to GitHub.
2. Import the repository into a separate Vercel Preview project or preview branch.
3. Configure the leaderboard environment variables in Vercel.
4. Verify gameplay and `/api/leaderboard` on the Preview URL.
5. Promote/connect to `moltwing.vercel.app` only after explicit production approval.

## Leaderboard trust model

The leaderboard is an off-chain arcade leaderboard. It retains the highest submitted score per full wallet address, but browser-generated scores are not cryptographically authoritative or an anti-cheat proof.

## Release identity

See [`RELEASE.json`](./RELEASE.json) for the exact Alpha 5.0 source identity and verification record.
