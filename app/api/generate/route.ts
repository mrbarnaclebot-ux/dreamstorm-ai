import { checkBotId } from "botid/server";
import { z } from "zod";
import { classifyError, generate, isPromptSafe } from "@/lib/generate";
import { addToGallery, galleryEnabled } from "@/lib/gallery";
import { ASPECTS, MAX_PROMPT, MODELS } from "@/lib/models";
import { refundQuota, takeQuota } from "@/lib/ratelimit";

export const maxDuration = 60;

const Body = z.object({
  prompt: z.string().trim().min(1).max(MAX_PROMPT),
  model: z.enum(MODELS.map((m) => m.id) as [string, ...string[]]),
  aspect: z.enum(ASPECTS),
  // One image per request: responses are capped at 4.5 MB and a 1MP data URL is ~1.5 MB.
  // The UI fans out up to MAX_IMAGES parallel requests.
  count: z.literal(1).default(1),
  share: z.boolean().default(false),
});

const fail = (status: number, code: string, error: string, extra: object = {}) =>
  Response.json({ error, code, ...extra }, { status });

export async function POST(req: Request) {
  if ((await checkBotId()).isBot) return fail(403, "bot", "Automated traffic isn't allowed.");

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "bad_request", "Check your prompt and settings.");
  const { prompt, model, aspect, count, share } = parsed.data;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const quota = takeQuota(ip, count);
  if (!quota.ok)
    return fail(429, "rate_limited", `Hourly limit reached. Try again in ${Math.ceil(quota.retryAfter / 60)} min.`, {
      retryAfter: quota.retryAfter,
    });

  const started = Date.now();
  try {
    const images = await generate({ prompt, model, aspect, count, signal: req.signal });

    let shared = false;
    if (share && galleryEnabled()) {
      try {
        if (await isPromptSafe(prompt)) {
          await Promise.all(images.map((img) => addToGallery(img, prompt, model)));
          shared = true;
        }
      } catch (err) {
        console.error("gallery share failed", err); // images still go back to the user
      }
    }

    return Response.json({
      images: images.map((img) => ({ src: `data:${img.mediaType};base64,${img.base64}` })),
      model,
      ms: Date.now() - started,
      shared,
    });
  } catch (err) {
    refundQuota(ip, count);
    if (req.signal.aborted) return fail(499, "failed", "Cancelled.");
    console.error("generate failed", err);
    const { status, code, message } = classifyError(err);
    return fail(status, code, message);
  }
}
