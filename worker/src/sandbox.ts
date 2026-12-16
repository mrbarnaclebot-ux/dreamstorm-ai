// Buyer side of a hire inside the offline litesvm marketplace. Used by the test and AGENC_MODE=sandbox.
import type { Address } from "@solana/kit";
import { facade, findHireRecordPda, findTaskPda, getTaskDecoder, values } from "@tetsuo-ai/marketplace-sdk";
import type { LocalMarketplace } from "@tetsuo-ai/marketplace-sdk/testing";
import type { ReadAccount } from "./worker.ts";

export const svmReader =
  (market: LocalMarketplace): ReadAccount =>
  async (address) => {
    const acc = market.svm.getAccount(address);
    return acc.exists ? { owner: acc.programAddress, data: acc.data } : null;
  };

export function taskState(market: LocalMarketplace, task: Address) {
  const acc = market.svm.getAccount(task);
  if (!acc.exists) throw new Error(`task ${task} not found`);
  return getTaskDecoder().decode(Uint8Array.from(acc.data));
}

/** Hire an (already attested) listing as a fresh funded buyer, then attest + pin the job spec. */
export async function sandboxHire(
  market: LocalMarketplace,
  seller: { agent: Address; listing: Address; listingSpecHash: Uint8Array },
  price: bigint,
  jobSpec: unknown,
  jobSpecUri: string,
) {
  const buyer = await market.fundedSigner();
  const buyerClient = market.clientFor(buyer);
  const taskId = values.randomId32();
  const { bytes: jobSpecHash } = await values.canonicalJobSpecHash(jobSpec);
  await buyerClient.hireFromListingHumanless({
    listing: seller.listing,
    providerAgent: seller.agent,
    creator: buyer,
    taskId,
    expectedPrice: price,
    expectedVersion: 1n,
    reviewWindowSecs: 86_400n,
    listingSpecHash: seller.listingSpecHash,
    taskJobSpecHash: jobSpecHash,
    moderator: market.moderator.address,
  });
  const [task] = await findTaskPda({ creator: buyer.address, taskId });
  const [hireRecord] = await findHireRecordPda({ task });
  await market.moderator.attestTask(task, jobSpecHash);
  await buyerClient.send([
    await facade.setTaskJobSpec({ task, creator: buyer, jobSpecHash, jobSpecUri, moderator: market.moderator.address }),
  ]);
  return { buyer, buyerClient, task, hireRecord };
}
