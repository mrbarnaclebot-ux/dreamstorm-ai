// Full AgenC hire lifecycle against the real compiled program in litesvm. No network, no keys, no money.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TaskStatus } from "@tetsuo-ai/marketplace-sdk";
import { startLocalMarketplace } from "@tetsuo-ai/marketplace-sdk/testing";
import { sandboxHire, svmReader, taskState } from "../src/sandbox.ts";
import { ensureRegistered, processTask, sha256, type WorkerCtx } from "../src/worker.ts";

// 1x1 transparent PNG
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const PRICE = 100_000_000n; // 0.1 SOL (sandbox lamports)

test("seller registers, lists, gets hired, delivers, and is paid", async () => {
  const market = await startLocalMarketplace();
  const seller = await market.fundedSigner();
  const client = market.clientFor(seller);
  const read = svmReader(market);

  const reg = await ensureRegistered({ client, read, endpoint: "https://sandbox.invalid", price: PRICE });
  // Idempotent: a second call must not try to re-create anything.
  assert.deepEqual(await ensureRegistered({ client, read, endpoint: "https://sandbox.invalid", price: PRICE }), reg);

  const specs = new Map<string, unknown>();
  const uploads: string[] = [];
  const ctx: WorkerCtx = {
    client,
    read,
    agent: reg.agent,
    listing: reg.listing,
    fetchSpec: async (uri) => specs.get(uri),
    deps: {
      isPromptSafe: async (p) => !p.includes("forbidden"),
      generate: async () => [{ base64: PNG_B64, mediaType: "image/png" }],
      upload: async (bytes, mediaType) => {
        uploads.push(mediaType);
        return { url: `https://blob.test/agenc/${Buffer.from(sha256(bytes)).toString("hex")}.png` };
      },
    },
  };

  // Happy path. The sandbox moderator stands in for AgenC's CLEAN attestations.
  await market.moderator.attestListing(reg.listing, reg.listingSpecHash);
  const spec = { prompt: "a lighthouse in a thunderstorm", aspect: "16:9" };
  specs.set("https://spec.test/1", spec);
  const hire = await sandboxHire(market, reg, PRICE, spec, "https://spec.test/1");
  const before = market.svm.getBalance(seller.address) ?? 0n;

  const result = await processTask(ctx, hire.task);
  assert.ok(result, "worker should take a hire of its own listing");
  assert.deepEqual(result.proofHash, sha256(Buffer.from(PNG_B64, "base64")));
  assert.deepEqual(uploads, ["image/png"]);

  await hire.buyerClient.acceptTaskResult({
    task: hire.task,
    worker: reg.agent,
    treasury: market.admin.address,
    creator: hire.buyer,
    workerAuthority: seller.address,
    hireRecord: hire.hireRecord,
  });

  const { status } = taskState(market, hire.task);
  assert.equal(status, TaskStatus.Completed);
  const paid = (market.svm.getBalance(seller.address) ?? 0n) - before;
  console.log(`seller net after claim+submit+accept: ${paid} lamports (price ${PRICE})`);
  assert.ok(paid > 0n, `seller should be paid, net ${paid}`);

  // Unsafe prompt: refused before claiming, task stays open.
  const bad = { prompt: "something forbidden" };
  specs.set("https://spec.test/2", bad);
  const hire2 = await sandboxHire(market, reg, PRICE, bad, "https://spec.test/2");
  await assert.rejects(processTask(ctx, hire2.task), /moderation/);
  assert.equal(taskState(market, hire2.task).currentWorkers, 0);

  // Tampered spec: content no longer matches the on-chain hash.
  specs.set("https://spec.test/1", { prompt: "swapped after pinning" });
  const hire3 = await sandboxHire(market, reg, PRICE, spec, "https://spec.test/1");
  await assert.rejects(processTask(ctx, hire3.task), /does not match/);
});
