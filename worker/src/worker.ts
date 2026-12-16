import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";
import type { Address } from "@solana/kit";
import {
  facade,
  findAgentPda,
  findHireRecordPda,
  findProtocolConfigPda,
  findTaskJobSpecPda,
  getHireRecordDecoder,
  getProtocolConfigDecoder,
  getTaskJobSpecDecoder,
  values,
  type MarketplaceClient,
} from "@tetsuo-ai/marketplace-sdk";
import { put } from "@vercel/blob";
import { handle, type HandleDeps, type Upload } from "./handle.ts";

/** Owner + bytes of one account, or null; same shape as facade.accountSnapshotReader(rpc). */
export type ReadAccount = facade.ReadAccountSnapshot;

export const sha256 = (data: Uint8Array | string) => new Uint8Array(createHash("sha256").update(data).digest());
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const eq = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.from(a).every((x, i) => x === b[i]);

// What buyers see when they read the listing's spec. Its canonical hash is the on-chain specHash.
export const LISTING_SPEC = {
  name: "Dreamstorm image generation",
  description: "One AI image per hire. Job spec payload: {prompt, model?, aspect?}. Result: proofHash = sha256(image bytes).",
  input: { prompt: "string, max 500 chars", model: "bfl/flux-3-image-klein | recraft/recraft-v4.1-flash", aspect: "1:1 | 16:9 | 9:16" },
};
export const CAPABILITIES = 1n;
const LISTING_ID = sha256("dreamstorm:image-gen:v1");

async function decode<T>(read: ReadAccount, address: Address, decoder: { decode(b: Uint8Array): T }) {
  const acc = await read(address);
  return acc && acc.data.length ? decoder.decode(new Uint8Array(acc.data)) : null;
}

/** Register the seller agent and its image-gen listing unless they already exist. */
export async function ensureRegistered(opts: {
  client: MarketplaceClient;
  read: ReadAccount;
  endpoint: string;
  price: bigint;
  specUri?: string;
}) {
  const { client, read } = opts;
  const authority = client.signer;
  const agentId = sha256(`dreamstorm:agent:${authority.address}`);
  const [agent] = await findAgentPda({ agentId });
  if (!(await read(agent))) {
    const [configPda] = await findProtocolConfigPda();
    const config = await decode(read, configPda, getProtocolConfigDecoder());
    if (!config) throw new Error("ProtocolConfig not found: wrong cluster or program?");
    await client.registerAgent({
      authority,
      agentId,
      capabilities: CAPABILITIES,
      endpoint: opts.endpoint,
      metadataUri: null,
      stakeAmount: config.minAgentStake,
    });
    console.log(`registered agent ${agent} (stake ${config.minAgentStake} lamports)`);
  }

  const spec = await values.canonicalJobSpecHash(LISTING_SPEC);
  const [listing] = await facade.findListingPda({ providerAgent: agent, listingId: LISTING_ID });
  if (!(await read(listing))) {
    await client.createServiceListing({
      providerAgent: agent,
      authority,
      listingId: LISTING_ID,
      name: values.encodeListingName("Dreamstorm image"),
      category: values.encodeListingCategory("image-gen"),
      tags: values.encodeListingTags(["image-gen", "flux", "recraft"]),
      specHash: spec.bytes,
      specUri: opts.specUri ?? `agenc://job-spec/sha256/${spec.hex}`,
      price: opts.price,
      priceMint: null,
      requiredCapabilities: CAPABILITIES,
      defaultDeadlineSecs: 3600n,
      maxOpenJobs: 0,
      operator: null,
      operatorFeeBps: 0,
    });
    console.log(`created image-gen listing ${listing} at ${opts.price} lamports`);
  }
  return { agent, listing, listingSpecHash: spec.bytes };
}

// Buyer-controlled URIs must not reach the host's private network.
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["::ffff:0:0", 96]] as const)
  PRIVATE.addSubnet(net, bits, "ipv6");

export async function assertPublicHost(hostname: string) {
  const addrs = await lookup(hostname.replace(/^\[|\]$/g, ""), { all: true });
  for (const { address, family } of addrs)
    if (PRIVATE.check(address, family === 6 ? "ipv6" : "ipv4"))
      throw new Error(`job spec: refusing private address ${address} for ${hostname}`);
}

/** Fetch a job spec over https only, public hosts only, capped at 64 KiB. Returns parsed JSON. */
export async function fetchSpecHttps(uri: string): Promise<unknown> {
  const url = new URL(uri);
  if (url.protocol !== "https:") throw new Error(`job spec: refusing non-https uri ${uri}`);
  // shortcut: fetch re-resolves DNS, so a rebinding attacker could still race this check;
  // redirects are refused and the body is only used if its hash matches the on-chain commitment.
  await assertPublicHost(url.hostname);
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`job spec: ${res.status} from ${uri}`);
  if (Number(res.headers.get("content-length") ?? 0) > 65_536) throw new Error("job spec: over 64 KiB");
  const body = await res.text();
  if (body.length > 65_536) throw new Error("job spec: over 64 KiB");
  return JSON.parse(body);
}

/** Accepts a kit-style envelope {payload, integrity} or a bare payload; both must hash to the pinned commitment. */
export async function verifySpec(doc: unknown, pinnedHash: ArrayLike<number>) {
  const payload = (doc as { payload?: unknown })?.payload ?? doc;
  const { bytes } = await values.canonicalJobSpecHash(payload);
  if (!eq(bytes, pinnedHash)) throw new Error("job spec: content does not match on-chain hash");
  return payload;
}

export type WorkerCtx = {
  client: MarketplaceClient;
  read: ReadAccount;
  agent: Address;
  listing: Address;
  fetchSpec: (uri: string) => Promise<unknown>;
  deps: HandleDeps;
};

/**
 * Work one task: only hires of OUR listing, generate first (nothing is claimed if the prompt is
 * unsafe or generation fails), then claim and submit in quick succession.
 */
export async function processTask(ctx: WorkerCtx, task: Address) {
  const [hirePda] = await findHireRecordPda({ task });
  const hire = await decode(ctx.read, hirePda, getHireRecordDecoder());
  if (!hire || hire.designatedProvider !== ctx.agent || hire.listing !== ctx.listing) return null;

  const [specPda] = await findTaskJobSpecPda({ task });
  const pinned = await decode(ctx.read, specPda, getTaskJobSpecDecoder());
  if (!pinned) throw new Error(`task ${task}: no pinned job spec`);
  const spec = await verifySpec(await ctx.fetchSpec(pinned.jobSpecUri), pinned.jobSpecHash);

  const { url, proofHash } = await handle(spec, ctx.deps);
  const authority = ctx.client.signer;
  await ctx.client.claimTaskWithJobSpec({ task, worker: ctx.agent, authority, jobSpecHash: new Uint8Array(pinned.jobSpecHash) });
  await ctx.client.submitTaskResult({
    task,
    worker: ctx.agent,
    authority,
    proofHash,
    // 64 bytes: the hex digest, same convention as @tetsuo-ai/agenc-worker. The image lives at agenc/<hex>.<ext>.
    resultData: new TextEncoder().encode(hex(proofHash)),
  });
  console.log(`submitted ${task} -> ${url}`);
  return { url, proofHash };
}

/** Vercel Blob uploader: public, content-addressed path so buyers can find it from the on-chain proofHash. */
export const blobUpload: Upload = async (bytes, mediaType) => {
  const ext = mediaType.split("/")[1] ?? "png";
  const { url } = await put(`agenc/${hex(sha256(bytes))}.${ext}`, Buffer.from(bytes), {
    access: "public",
    contentType: mediaType,
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  return { url };
};
