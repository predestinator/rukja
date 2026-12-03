import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveToken, KNOWN, issuerFor } from "../src/tokens.js";
import { toRaw, fromRaw, endpoints } from "../src/data.js";
import { mergePolicy, DEFAULT_POLICY } from "../src/policy.js";

test("resolves symbols case-insensitively and accepts mint addresses", () => {
  assert.equal(resolveToken("sol").mint, KNOWN.SOL.mint);
  assert.equal(resolveToken(" Bonk ").mint, KNOWN.BONK.mint);
  const m = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
  assert.deepEqual(resolveToken(m), { symbol: null, mint: m, decimals: null, cgId: null });
  assert.throws(() => resolveToken("DOGE"), /Unknown token/);
  assert.throws(() => resolveToken("0x0000000000000000000000000000000000000000"), /Unknown token/);
});

test("toRaw converts decimal strings exactly", () => {
  assert.equal(toRaw("1", 9), 1000000000n);
  assert.equal(toRaw("0.000000001", 9), 1n);
  assert.equal(toRaw("123.45", 6), 123450000n);
  assert.throws(() => toRaw("0.0000000001", 9), /more than 9 decimals/);
  assert.throws(() => toRaw("0", 9), /above zero/);
  assert.throws(() => toRaw("-1", 9), /Bad amount/);
  assert.throws(() => toRaw("1e3", 9), /Bad amount/);
  assert.equal(fromRaw("1500000", 6), 1.5);
});

test("policy overrides are validated", () => {
  assert.equal(mergePolicy({ warnImpactPct: "2" }).warnImpactPct, 2);
  assert.equal(mergePolicy({}).blockQuoteGapPct, DEFAULT_POLICY.blockQuoteGapPct);
  assert.throws(() => mergePolicy({ nope: 1 }), /Unknown policy key/);
  assert.throws(() => mergePolicy({ warnImpactPct: "x" }), /must be a number/);
});

test("endpoint selection keeps keys in headers", () => {
  assert.equal(endpoints({}).mode, "keyless");
  assert.equal(endpoints({}).onchain, "https://api.geckoterminal.com/api/v2");
  const d = endpoints({ cgKey: "k", cgPlan: "demo" });
  assert.equal(d.headers["x-cg-demo-api-key"], "k");
  assert.equal(d.onchain, "https://api.coingecko.com/api/v3/onchain");
  const p = endpoints({ cgKey: "k" });
  assert.equal(p.headers["x-cg-pro-api-key"], "k");
  assert.match(p.onchain, /^https:\/\/pro-api\.coingecko\.com/);
});

test("issuer registry matches stablecoins by mint and xStocks by authority", () => {
  assert.equal(issuerFor(KNOWN.USDC.mint, {}).issuer, "Circle");
  assert.equal(issuerFor("x", { freezeAuthority: "JDq14BWvqCRFNu1krb12bcRpbGtJZ1FLEakMw6FdxJNs" }).level, "warn");
  assert.equal(issuerFor("x", { freezeAuthority: "11111111111111111111111111111111" }), null);
});

test("web copy of the core matches src", () => {
  for (const f of ["index.js", "data.js", "evaluate.js", "policy.js", "tokens.js", "size.js"]) {
    const a = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
    const b = readFileSync(new URL(`../docs/lib/${f}`, import.meta.url), "utf8");
    assert.equal(a, b, `docs/lib/${f} is stale: run npm run build:web`);
  }
});
