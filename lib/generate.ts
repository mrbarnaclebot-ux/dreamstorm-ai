import { generateImage, generateText } from "ai";
import { type Aspect, findModel } from "./models";

// Shared by /api/generate and the AgenC worker.
export async function generate(opts: {
  prompt: string;
  model: string;
  aspect: Aspect;
  count: number;
  signal?: AbortSignal;
}) {
  const model = findModel(opts.model);
  if (!model) throw new Error(`Unknown model ${opts.model}`);
  const { images } = await generateImage({
    model: model.id,
    prompt: opts.prompt,
    size: model.sizes[opts.aspect],
    n: opts.count,
    abortSignal: opts.signal,
  });
  return images.map((img) => ({ base64: img.base64, mediaType: img.mediaType }));
}

// Cheap LLM check before anything becomes public (gallery, AgenC deliveries).
export async function isPromptSafe(prompt: string): Promise<boolean> {
  const { text } = await generateText({
    model: "anthropic/claude-haiku-5.5",
    system:
      "You moderate prompts for a public AI image gallery. Reply with exactly SAFE or UNSAFE. " +
      "UNSAFE: sexual content, minors in any sexualized context, graphic gore, hate symbols or slurs, " +
      "harassment of real private people, instructions for weapons or crime. Everything else is SAFE.",
    prompt,
    maxOutputTokens: 5,
  });
  return text.trim().toUpperCase().startsWith("SAFE");
}

// Gateway errors arrive in several shapes; map the ones users should understand.
export function classifyError(err: unknown): { code: string; message: string; status: number } {
  const msg = String((err as { message?: string })?.message ?? err);
  if (/credit|insufficient|payment|402|billing|quota/i.test(msg))
    return { code: "no_credits", status: 402, message: "The image service is out of credits right now. Please try again later." };
  if (/safety|moderation|content policy|nsfw|blocked/i.test(msg))
    return { code: "moderation", status: 422, message: "That prompt was blocked by the model's safety filter." };
  if (/auth|unauthorized|401|403|api key|oidc/i.test(msg))
    return { code: "not_configured", status: 503, message: "The image service isn't connected yet." };
  return { code: "failed", status: 502, message: "Generation failed. Try a different prompt or model." };
}
