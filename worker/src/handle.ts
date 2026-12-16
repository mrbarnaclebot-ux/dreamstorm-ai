import { createHash } from "node:crypto";
import { generate, isPromptSafe } from "../../lib/generate.ts";
import { ASPECTS, DEFAULT_MODEL, MAX_PROMPT, findModel, type Aspect } from "../../lib/models.ts";

/** The job-spec payload a buyer pins for a Dreamstorm hire. */
export type JobSpec = { prompt: string; model?: string; aspect?: Aspect };
export type Upload = (bytes: Uint8Array, mediaType: string) => Promise<{ url: string }>;
export type HandleDeps = {
  upload: Upload;
  generate?: typeof generate;
  isPromptSafe?: typeof isPromptSafe;
};

// Job specs come from strangers: validate every field before spending on generation.
export function parseJobSpec(raw: unknown): Required<JobSpec> {
  const s = raw as Partial<JobSpec> | null;
  if (!s || typeof s.prompt !== "string" || !s.prompt.trim()) throw new Error("job spec: prompt is required");
  if (s.prompt.length > MAX_PROMPT) throw new Error(`job spec: prompt over ${MAX_PROMPT} chars`);
  const model = s.model ?? DEFAULT_MODEL;
  if (typeof model !== "string" || !findModel(model)) throw new Error(`job spec: unknown model ${String(model)}`);
  const aspect = s.aspect ?? "1:1";
  if (!ASPECTS.includes(aspect)) throw new Error(`job spec: unknown aspect ${String(aspect)}`);
  return { prompt: s.prompt.trim(), model, aspect };
}

export async function handle(rawSpec: unknown, deps: HandleDeps) {
  const spec = parseJobSpec(rawSpec);
  const safe = await (deps.isPromptSafe ?? isPromptSafe)(spec.prompt);
  if (!safe) throw new Error("job spec: prompt rejected by moderation");
  const [image] = await (deps.generate ?? generate)({ ...spec, count: 1 });
  if (!image) throw new Error("generator returned no image");
  const bytes = Buffer.from(image.base64, "base64");
  const proofHash = new Uint8Array(createHash("sha256").update(bytes).digest());
  const { url } = await deps.upload(bytes, image.mediaType);
  return { url, proofHash };
}
