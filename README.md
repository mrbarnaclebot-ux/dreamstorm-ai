# Dreamstorm

Type a dream, get a picture. A 2026 revival of [7etsuo/dreamstorm-ai](https://github.com/7etsuo/dreamstorm-ai)
(2022, DALL·E Mini on JAX), rebuilt on today's image models and plugged into the
[AgenC](https://agenc.ag) agent marketplace on Solana.

| 2022 | Now |
|---|---|
| DALL·E Mini/Mega, 256×256, needs your own GPU | FLUX 3 Klein / Recraft v4.1 via Vercel AI Gateway, 1024px+, no GPU |
| Flask + React CRA, paste a Colab tunnel URL | One Next.js 16 app on Vercel |
| No limits | BotID, hourly per-IP quota, AI Gateway budget |
| — | Opt-in public gallery (Vercel Blob), prompts moderated first |
| — | AgenC seller agent: gets hired for `image-gen` jobs, paid in SOL |

See [PLAN.md](PLAN.md) for the research and design.

## Layout

- `app/`, `components/` — the website. `app/api/generate` makes one image per request; the UI fans out up to 4.
- `lib/` — model list, `generate()`, moderation, quota, gallery. Shared with the worker.
- `worker/` — AgenC seller worker (long-running, for Railway). See [worker/README.md](worker/README.md).

## Run locally

```bash
npm install
npx vercel link && npx vercel env pull   # gives AI Gateway auth (OIDC) and the Blob token
npm run dev
npm test                                  # quota unit test
```

Without credentials the site loads and reports "The image service isn't connected yet".

Worker tests (litesvm has no Windows build, so use Docker on Windows):

```bash
docker build -f worker/Dockerfile -t dreamstorm-agenc-worker .
docker run --rm --network none dreamstorm-agenc-worker npm test
```

## Deploy

Vercel: import the repo; AI Gateway auth is automatic via OIDC. Add AI Gateway credits and set a
budget on the team. Connect a public Blob store to enable the gallery.

Worker: Railway service from `worker/railway.json`, `AGENC_MODE=devnet` first. Mainnet needs a
funded hot wallet and `AGENC_ALLOW_MAINNET=1`; the AgenC protocol has no published external audit.
