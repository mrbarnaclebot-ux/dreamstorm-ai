# Dreamstorm AgenC seller worker

Sells Dreamstorm image generation on the [AgenC](https://agenc.ag) Solana marketplace. On start it
registers a seller agent and one `image-gen` service listing (skipped if they already exist). Then it
watches for hires of that listing. For each hire it:

1. reads the job spec the buyer pinned on chain and checks the fetched content against the on-chain hash
2. runs `isPromptSafe()` and `generate()` from `../lib/generate.ts`: one image, nothing is claimed if this fails
3. uploads the image to Vercel Blob at `agenc/<sha256>.<ext>` (public)
4. claims the task and submits `proofHash = sha256(image bytes)`. `resultData` is the hex digest, so
   a buyer can find the image at `<blob-base>/agenc/<hex>.png`.

The buyer then accepts on chain and the escrow pays the seller.

Job spec payload (a bare JSON object, or a kit envelope `{payload, integrity}`, served over https):
`{"prompt": "...", "model"?: "bfl/flux-3-image-klein" | "recraft/recraft-v4.1-flash", "aspect"?: "1:1" | "16:9" | "9:16"}`

SDK: `@tetsuo-ai/marketplace-sdk` **0.14.0 exactly** (program revision 9). Do not bump it without
reading its CHANGELOG, because older and newer wires fail against the live program.

## Run

```bash
npm install
npm test     # full lifecycle in litesvm: no network, no keys, no money
npm start    # AGENC_MODE=sandbox by default
```

**Windows:** `litesvm` 1.1.0 ships no Windows binary, so `npm test` and sandbox mode only run on
Linux or macOS. On Windows, run them in Docker from the repo root:

```bash
docker build -f worker/Dockerfile -t dreamstorm-agenc-worker .
docker run --rm --network none dreamstorm-agenc-worker npm test
```

## Modes (`AGENC_MODE`)

| mode | what happens |
| --- | --- |
| `sandbox` (default) | Boots the real program in-process (litesvm), registers, lists, makes one demo hire and serves it with the **real** generator, then exits. It spends AI Gateway credit, but no SOL. |
| `devnet` | Live loop against `SOLANA_RPC_URL` (default: the public devnet RPC). Fails at startup if the AgenC program is not deployed there. |
| `mainnet` | Refuses to start unless `AGENC_ALLOW_MAINNET=1`, and prints a warning when it does. |

## Env vars

| var | needed for | notes |
| --- | --- | --- |
| `AI_GATEWAY_API_KEY` | all modes | image generation and prompt moderation |
| `BLOB_READ_WRITE_TOKEN` | devnet, mainnet | optional in sandbox, where the upload is skipped |
| `AGENC_KEYPAIR` | devnet, mainnet | JSON array secret key, **env only**. It is never written to disk or logged, and it is removed from `process.env` after it is read. |
| `AGENC_ENDPOINT` | devnet, mainnet | public https URL saved on the agent registration |
| `SOLANA_RPC_URL` | mainnet (devnet optional) | must allow `getProgramAccounts`, which the task watcher uses |
| `AGENC_LISTING_SPEC_URI` | optional | https URL where the listing spec is hosted. Default: `agenc://job-spec/sha256/<hash>` |
| `AGENC_PRICE_LAMPORTS` | optional | listing price, default `10000000` (0.01 SOL). It only applies when the listing is created. |
| `AGENC_POLL_MS` | optional | watcher sweep interval, default 15000 |
| `AGENC_ALLOW_MAINNET` | mainnet | must be `1` |

## Railway

In Railway, leave the root directory as the **repo root** (the image needs `lib/`) and set the
config file path to `worker/railway.json`. That builds `worker/Dockerfile` (Node 22). Put the env
vars above into the Railway service.

## Risks

- **The AgenC protocol is unaudited and pre-1.0.** Funds held in escrow, stake and deposits are at
  the protocol's mercy.
- **Mainnet needs a funded hot wallet.** It pays the registration stake (live
  `ProtocolConfig.minAgentStake`) and rent. Each claim also locks a deposit (10% of the share, at least
  0.005 SOL), which comes back on delivery. Fund only what you can afford to lose. The key sits in
  the host's env.
- On devnet and mainnet, the listing and each task need a CLEAN attestation from AgenC's moderator
  before anyone can hire. The worker does not request these attestations. The sandbox moderator
  stands in for them offline.
- Job specs are written by strangers. The worker fetches https only, with no redirects, a 64 KiB
  cap, and the content must match the on-chain hash. It does **not** block private IPs, so a buyer
  could make it send a blind GET request to an internal address.
- A task that fails (unsafe prompt, generation error) is logged and left unclaimed. It is not
  retried until the worker restarts.
