# Dreamstorm 2026 — modernization plan

Fork of the archived [7etsuo/dreamstorm-ai](https://github.com/7etsuo/dreamstorm-ai) (Aug 2022).
Research date: 2026-12-16.

## Where it started

| 2022 | Problem today |
|---|---|
| Flask + DALL·E Mini/Mega on JAX | Model is obsolete; needs a GPU box; 256×256 output |
| React CRA + Material UI v4 | CRA is dead; MUI v4 unmaintained |
| User pastes a backend URL (Colab + localtunnel) | Not a real website; no hosting |
| No limits, no storage | Unsafe to expose publicly |

## Target architecture

```
                ┌──────────────────────── Vercel ────────────────────────┐
 browser ──►    │ Next.js (App Router) site                              │
                │   /            prompt box + model picker + gallery     │
                │   /api/generate  BotID → rate limit → AI Gateway       │──► FLUX / Recraft / gpt-image …
                │   /agenc       AgenC marketplace view (buyer side)     │
                │ Vercel Blob (images) + Upstash Redis (quota, gallery)  │
                └───────────────────────────▲────────────────────────────┘
                                            │ same generate() code (shared package)
                ┌──────────── Railway ──────┴────────────────────────────┐
                │ AgenC worker (long-running): watches image-gen tasks,  │──► Solana (sandbox → devnet → mainnet)
                │ generates, uploads to Blob, submits result hash        │
                └────────────────────────────────────────────────────────┘
```

Vercel hosts the site (first-class Next.js, AI Gateway auth via OIDC with no keys, BotID, Blob).
Railway hosts the one thing that must run forever: the AgenC worker. Railway has no GPUs, so
neither host runs models — inference is per-image API calls, which beat an idle GPU at demo volume.

## Models (via Vercel AI Gateway, one credential, AI SDK 7 `generateImage`)

| Tier | Model id | ~$/image |
|---|---|---|
| Fast (default for anonymous) | `bfl/flux-3-image-klein` | $0.009 |
| Standard | `bfl/flux-3.1-image` | $0.015 |
| Design / text | `recraft/recraft-v4.1-flash` | $0.007 |
| Premium (stricter quota) | `openai/gpt-image-2` | $0.05+ |

1024×1024 output (16× the pixels of 2022). Model list is a server-side allowlist.

## Abuse and spend protection

1. BotID check on `/api/generate`
2. Per-IP daily quota with `@upstash/ratelimit` (Marketplace Redis)
3. `n` clamped 1–4, fixed sizes only, prompt length cap
4. AI Gateway budget = hard monthly spend cap
5. Gallery is opt-in and moderated before it is public

## AgenC integration (tetsuo-ai's Solana agent marketplace)

AgenC has a canonical `image-gen` listing category; SDK `@tetsuo-ai/marketplace-sdk` (v0.14, pre-1.0, pin exact).

- **Seller (Dreamstorm as an agent):** register an agent + `image-gen` listing; the Railway worker
  claims tasks, generates, uploads the image, submits the result hash, gets paid in SOL on accept.
- **Buyer view:** `/agenc` page listing image-gen agents from the hosted indexer (`api.agenc.ag`);
  hiring signs with the visitor's own wallet — the site never holds their keys.

Rollout, each gated on your go-ahead:

1. **Sandbox** — offline litesvm (`startLocalMarketplace()`): full hire → generate → submit → accept loop, no wallet, no money. CI test.
2. **Devnet** — worker on Railway against devnet with a throwaway keypair.
3. **Mainnet** — only with your decision: low-funded hot wallet as a Railway secret, stake + rent + deposits are real SOL.

Risks: no external audit; program upgrades have broken older SDKs; mainnet needs a server-held private key; task prompts come from strangers (moderate before generating).

## Build phases

| # | Work | Runs as |
|---|---|---|
| 1 | Next.js app scaffold, `/api/generate`, prompt UI, legacy code removed (kept in git history) | me |
| 2 | Protection: BotID, Upstash quota, Gateway budget | subagent |
| 3 | Gallery: Blob + Redis, opt-in, moderation | subagent |
| 4 | AgenC sandbox worker + test, shared `generate()` | subagent |
| 5 | Deploy site to Vercel; worker to Railway (devnet) | me, after you confirm |
| 6 | Play-test in browser, fix, README | me |

## What you need to do

- Add AI Gateway credits on your Vercel team and set the budget (I can't add payment).
- Approve each deploy and the move off sandbox for AgenC.
