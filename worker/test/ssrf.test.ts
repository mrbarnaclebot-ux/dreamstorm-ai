import { test } from "node:test";
import assert from "node:assert/strict";
import { assertPublicHost, fetchSpecHttps } from "../src/worker.ts";

test("job spec fetch refuses private and non-https targets", async () => {
  for (const h of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.10", "[::1]", "localhost"])
    await assert.rejects(assertPublicHost(h), /private address/, h);
  await assert.rejects(fetchSpecHttps("http://example.com/spec.json"), /non-https/);
  await assert.rejects(fetchSpecHttps("https://127.0.0.1/spec.json"), /private address/);
});
