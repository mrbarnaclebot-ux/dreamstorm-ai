// AgenC seller worker entrypoint. AGENC_MODE=sandbox (default) | devnet | mainnet.
import { createKeyPairSignerFromBytes, createSolanaRpc, type Address } from "@solana/kit";
import { createMarketplaceClient, facade, TaskStatus, watchClaimableTasks } from "@tetsuo-ai/marketplace-sdk";
import type { Upload } from "./handle.ts";
import { blobUpload, CAPABILITIES, ensureRegistered, fetchSpecHttps, processTask, type WorkerCtx } from "./worker.ts";

const env = process.env;
const mode = env.AGENC_MODE ?? "sandbox";
const price = BigInt(env.AGENC_PRICE_LAMPORTS ?? "10000000"); // 0.01 SOL
const upload: Upload = env.BLOB_READ_WRITE_TOKEN
  ? blobUpload
  : async () => {
      if (mode !== "sandbox") throw new Error("BLOB_READ_WRITE_TOKEN is required outside sandbox");
      return { url: "sandbox://not-uploaded" };
    };

if (!["sandbox", "devnet", "mainnet"].includes(mode)) throw new Error(`AGENC_MODE must be sandbox|devnet|mainnet, got ${mode}`);
if (mode === "mainnet") {
  if (env.AGENC_ALLOW_MAINNET !== "1") throw new Error("Refusing mainnet: set AGENC_ALLOW_MAINNET=1 if you really mean it.");
  console.warn("WARNING: mainnet mode. Real SOL is staked, deposited and earned. The protocol is unaudited; use a low-funded hot wallet.");
}
if (!env.AI_GATEWAY_API_KEY) console.warn("AI_GATEWAY_API_KEY is not set: generation and moderation will fail.");

if (mode === "sandbox") await sandboxDemo();
else await live();

/** Offline: boot litesvm, register + list, run one hire end to end with the real generator. */
async function sandboxDemo() {
  const { startLocalMarketplace } = await import("@tetsuo-ai/marketplace-sdk/testing");
  const { sandboxHire, svmReader, taskState } = await import("./sandbox.ts");
  const market = await startLocalMarketplace();
  const seller = await market.fundedSigner();
  const client = market.clientFor(seller);
  const read = svmReader(market);
  const reg = await ensureRegistered({ client, read, endpoint: "https://sandbox.invalid", price });
  await market.moderator.attestListing(reg.listing, reg.listingSpecHash);

  const spec = { prompt: env.AGENC_DEMO_PROMPT ?? "a lighthouse in a thunderstorm, oil painting" };
  const hire = await sandboxHire(market, reg, price, spec, "sandbox://spec");
  const before = market.svm.getBalance(seller.address) ?? 0n;
  const ctx: WorkerCtx = { client, read, ...reg, fetchSpec: async () => spec, deps: { upload } };
  await processTask(ctx, hire.task);
  await hire.buyerClient.acceptTaskResult({
    task: hire.task,
    worker: reg.agent,
    treasury: market.admin.address,
    creator: hire.buyer,
    workerAuthority: seller.address,
    hireRecord: hire.hireRecord,
  });
  const { status } = taskState(market, hire.task);
  const paid = (market.svm.getBalance(seller.address) ?? 0n) - before;
  console.log(`sandbox task ${TaskStatus[status]}; seller net ${paid} sandbox lamports`);
}

/** devnet / mainnet: register if needed, then watch, claim, generate, submit forever. */
async function live() {
  if (!env.AGENC_KEYPAIR) throw new Error("AGENC_KEYPAIR (JSON array secret key) is required");
  if (!env.AGENC_ENDPOINT) throw new Error("AGENC_ENDPOINT (public https URL for the agent) is required");
  const rpcUrl = env.SOLANA_RPC_URL ?? (mode === "devnet" ? "https://api.devnet.solana.com" : undefined);
  if (!rpcUrl) throw new Error("SOLANA_RPC_URL is required on mainnet");
  const signer = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(env.AGENC_KEYPAIR)));
  delete env.AGENC_KEYPAIR; // keep the secret out of anything that reads env later

  const rpc = createSolanaRpc(rpcUrl);
  const client = createMarketplaceClient({ rpc, signer });
  const read = facade.accountSnapshotReader(rpc);
  console.log(`${mode}: seller wallet ${signer.address}`);
  const reg = await ensureRegistered({ client, read, endpoint: env.AGENC_ENDPOINT, price, specUri: env.AGENC_LISTING_SPEC_URI });
  console.log(`agent ${reg.agent}, listing ${reg.listing}. Watching for hires...`);

  const ctx: WorkerCtx = { client, read, ...reg, fetchSpec: fetchSpecHttps, deps: { upload } };
  let queue = Promise.resolve();
  // One task at a time: each claim locks a deposit, so never hold more than one.
  const enqueue = (task: Address) =>
    (queue = queue.then(() => processTask(ctx, task)).then(
      () => undefined,
      (err) => console.error(`task ${task} failed:`, err instanceof Error ? err.message : err),
    ));
  const watch = watchClaimableTasks({
    rpc,
    filter: { capabilities: CAPABILITIES },
    pollIntervalMs: Number(env.AGENC_POLL_MS ?? 15_000),
    onTask: (t) => enqueue(t.task),
    onError: (err) => console.error("watch error:", err instanceof Error ? err.message : err),
  });
  for (const sig of ["SIGINT", "SIGTERM"] as const)
    process.once(sig, () => void watch.stop().then(() => queue).then(() => process.exit(0)));
}
