import { test } from "node:test";
import assert from "node:assert/strict";
import { IMAGES_PER_WINDOW, refundQuota, takeQuota } from "./ratelimit.ts";

test("quota blocks past the window limit, refunds, and resets", () => {
  const t = 1_000;
  for (let i = 0; i < IMAGES_PER_WINDOW; i++) assert.equal(takeQuota("a", 1, t).ok, true);
  const blocked = takeQuota("a", 1, t);
  assert.equal(blocked.ok, false);
  assert.ok(!blocked.ok && blocked.retryAfter > 0);
  assert.equal(takeQuota("b", 1, t).ok, true, "other keys unaffected");
  refundQuota("a", 1);
  assert.equal(takeQuota("a", 1, t).ok, true, "refund frees a slot");
  assert.equal(takeQuota("a", 1, t + 60 * 60 * 1000).ok, true, "window resets");
});
