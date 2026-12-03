// Hits the real APIs. Run with: npm run test:live
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSwap } from "../src/index.js";

test("live: SOL -> BONK returns a verdict with all sources ok", { skip: !process.env.LIVE }, async () => {
  const r = await checkSwap({ from: "SOL", to: "BONK", amount: "1" });
  assert.ok(["PASS", "WARN", "BLOCK"].includes(r.verdict));
  for (const s of r.sources) assert.ok(s.ok, `${s.id}: ${s.error}`);
});
