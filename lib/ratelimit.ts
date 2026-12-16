// shortcut: per-instance memory, so limits reset on cold start and aren't shared across instances.
// Backstops: Vercel WAF rate-limit rule on /api/generate and the AI Gateway budget.
// Upgrade to @upstash/ratelimit (Marketplace Redis) if abuse shows up.
const WINDOW_MS = 60 * 60 * 1000;
export const IMAGES_PER_WINDOW = 12;

const hits = new Map<string, { used: number; reset: number }>();

export function takeQuota(key: string, images: number, now = Date.now()) {
  let entry = hits.get(key);
  if (!entry || entry.reset <= now) {
    entry = { used: 0, reset: now + WINDOW_MS };
    hits.set(key, entry);
  }
  if (entry.used + images > IMAGES_PER_WINDOW) {
    return { ok: false as const, retryAfter: Math.ceil((entry.reset - now) / 1000) };
  }
  entry.used += images;
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  return { ok: true as const };
}

export function refundQuota(key: string, images: number) {
  const entry = hits.get(key);
  if (entry) entry.used = Math.max(0, entry.used - images);
}
