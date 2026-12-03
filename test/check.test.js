import { test } from "node:test";
import assert from "node:assert/strict";
import { gather, evaluate, mergePolicy, checkSwap, findSafeSize } from "../src/index.js";
import { formatReport } from "../src/format.js";
import { clearCache } from "../src/data.js";
import { loadFixture, fixtureFetch, optsFor } from "./helpers.js";

const policy = mergePolicy();
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const SOL = "So11111111111111111111111111111111111111112";

async function run(name, patch, extra = {}) {
  const fx = loadFixture(name);
  const f = fixtureFetch(fx, patch, extra);
  const ev = await gather({ from: fx.from, to: fx.to, amount: fx.amount }, optsFor(fx, f, extra.opts));
  return { fx, f, ev, r: evaluate(ev, mergePolicy(extra.policy)) };
}
const byId = (r, id) => r.checks.find((c) => c.id === id);
const rpcMint = (json, i) => json.result.value[i].data.parsed.info;

test("BONK: a normal swap passes and every number is backed by a live source", async () => {
  const { fx, r } = await run("bonk");
  assert.equal(r.verdict, "PASS");
  const ok = new Set(r.sources.filter((s) => s.ok).map((s) => s.id));
  for (const c of r.checks) for (const s of c.sources) assert.ok(ok.has(s), `${c.id} cites ${s}`);

  // Recompute the quote gap by hand from the raw responses.
  const call = (k) => fx.calls.find((c) => c.url.includes(k)).json;
  const prices = call("/token_price/").data.attributes.token_prices;
  const out = Number(call("/quote").outAmount) / 1e5;
  const fair = (2 * Number(prices[SOL])) / Number(prices[BONK]);
  const gap = (out / fair - 1) * 100;
  assert.ok(Math.abs(byId(r, "quote_gap").value - gap) < 1e-3);
  assert.ok(Math.abs(r.trade.usd - 2 * Number(prices[SOL])) < 1e-9);
  assert.ok(r.trade.inr > r.trade.usd * 50, "INR value uses the Coingecko USDC/INR rate");
});

test("NVDAx: tokenized stock gets WARN, not BLOCK, and the UI multiplier is applied", async () => {
  const { fx, ev, r } = await run("nvdax");
  assert.equal(r.verdict, "WARN");
  assert.equal(byId(r, "freeze_authority").status, "warn");
  assert.match(byId(r, "freeze_authority").detail, /xStocks/);
  assert.equal(byId(r, "token_extensions").status, "warn");
  assert.match(byId(r, "token_extensions").detail, /permanent delegate/);
  const mult = ev.data.uiMultiplier.to;
  assert.ok(mult > 1, "xStock has a scaled UI multiplier above 1");
  const q = fx.calls.find((c) => c.url.includes("/quote")).json;
  assert.ok(Math.abs(r.trade.quoteOut - (Number(q.outAmount) / 1e8) * mult) < 1e-12);
});

test("the same xStock mint with an unknown authority is blocked", async () => {
  const { r } = await run("nvdax", (kind, json) => {
    if (kind !== "rpc") return;
    const i = rpcMint(json, 1);
    i.freezeAuthority = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
    for (const e of i.extensions) if (e.extension === "permanentDelegate") e.state.delegate = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
  });
  assert.equal(r.verdict, "BLOCK");
  assert.equal(byId(r, "freeze_authority").status, "block");
  assert.equal(byId(r, "token_extensions").status, "block");
});

test("USDC: issuer freeze authority is info, verdict PASS", async () => {
  const { r } = await run("usdc");
  assert.equal(byId(r, "freeze_authority").status, "info");
  assert.equal(r.verdict, "PASS");
});

test("token minutes old with thin liquidity gets WARN with reasons", async () => {
  const { r } = await run("fresh");
  assert.equal(r.verdict, "WARN");
  assert.equal(byId(r, "liquidity").status, "warn");
  assert.equal(byId(r, "pool_age").status, "warn");
  assert.ok(byId(r, "pool_age").value < 1);
});

test("live freeze authority on an unknown token blocks", async () => {
  const { r } = await run("bonk", (k, j) => k === "rpc" && (rpcMint(j, 1).freezeAuthority = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"));
  assert.equal(r.verdict, "BLOCK");
  assert.match(r.summary, /Freeze authority/);
});

test("live mint authority warns, and a Coingecko/chain mismatch is flagged", async () => {
  const { r } = await run("bonk", (k, j) => k === "rpc" && (rpcMint(j, 1).mintAuthority = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"));
  assert.equal(byId(r, "mint_authority").status, "warn");
  assert.equal(byId(r, "source_disagreement").status, "warn");
  assert.equal(r.verdict, "WARN");
});

for (const [bps, want] of [
  [200, "warn"],
  [1000, "block"],
]) {
  test(`Token-2022 transfer fee of ${bps} bps -> ${want}`, async () => {
    const { r } = await run("bonk", (k, j) => {
      if (k !== "rpc") return;
      j.result.value[1].owner = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
      rpcMint(j, 1).extensions = [
        { extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: bps } } },
      ];
    });
    assert.equal(byId(r, "token_extensions").status, want);
    assert.match(byId(r, "token_extensions").detail, new RegExp(`transfer fee ${bps / 100}%`));
  });
}

test("paused token blocks even for a known issuer", async () => {
  const { r } = await run("nvdax", (k, j) => {
    if (k !== "rpc") return;
    for (const e of rpcMint(j, 1).extensions) if (e.extension === "pausableConfig") e.state.paused = true;
  });
  assert.equal(byId(r, "token_extensions").status, "block");
  assert.equal(r.verdict, "BLOCK");
});

test("honeypot flag from Coingecko blocks", async () => {
  const { r } = await run("bonk", (k, j) => k === "info" && (j.data.attributes.is_honeypot = "yes"));
  assert.equal(byId(r, "honeypot").status, "block");
  assert.equal(r.verdict, "BLOCK");
});

test("a quote 10% under market blocks; 3% under warns", async () => {
  for (const [cut, want] of [
    [0.9, "block"],
    [0.97, "warn"],
  ]) {
    const { r } = await run("bonk", (k, j) => k === "quote" && (j.outAmount = String(Math.floor(Number(j.outAmount) * cut))));
    assert.equal(byId(r, "quote_gap").status, want, `cut ${cut}`);
  }
});

test("a quote far better than market is a WARN about stale data, not a PASS", async () => {
  const { r } = await run("bonk", (k, j) => k === "quote" && (j.outAmount = String(Number(j.outAmount) * 2)));
  assert.equal(byId(r, "quote_gap").status, "warn");
  assert.match(byId(r, "quote_gap").detail, /stale/);
});

test("trade size vs liquidity blocks a whale trade", async () => {
  const { r } = await run("fresh");
  const liq = r.checks.find((c) => c.id === "liquidity").value;
  const big = await run("fresh", undefined, { policy: { blockTradeToLiquidityPct: 1 } });
  assert.ok(liq > 0);
  assert.equal(byId(big.r, "trade_vs_liquidity").status, "block");
});

test("when a source fails the check says unknown and the verdict never passes", async () => {
  const { r } = await run("bonk", undefined, { fail: ["info", "rpc"] });
  assert.equal(r.verdict, "WARN");
  assert.equal(byId(r, "freeze_authority").status, "unknown");
  assert.equal(byId(r, "token_info").status, "unknown");
  assert.ok(r.sources.find((s) => s.id === "cg_token_info").error);
});

test("with a paid key, calls go to pro-api with the key in a header, never in report URLs", async () => {
  const fx = loadFixture("bonk");
  const f = fixtureFetch(fx);
  const r = await checkSwap({ from: "SOL", to: "BONK", amount: "2" }, optsFor(fx, f, { cgKey: "SECRET123" }));
  const cg = f.seen.filter((s) => s.url.includes("coingecko"));
  assert.ok(cg.length >= 4);
  for (const s of cg) {
    assert.match(s.url, /^https:\/\/pro-api\.coingecko\.com/);
    assert.equal(s.headers["x-cg-pro-api-key"], "SECRET123");
  }
  const text = JSON.stringify(r) + formatReport(r);
  assert.ok(!text.includes("SECRET123"));
  assert.ok(!text.includes("pro-api"));
  assert.equal(r.mode, "paid key");
});

test("safe size: doubles until a WARN limit is crossed", async () => {
  const fx = loadFixture("bonk");
  const base = fixtureFetch(fx);
  const ev = await gather({ from: "SOL", to: "BONK", amount: "2" }, optsFor(fx, base));
  const q = fx.calls.find((c) => c.url.includes("/quote")).json;
  const rate = Number(q.outAmount) / Number(q.inAmount);
  // Impact grows with size: 0.1% per SOL.
  const fakeJup = async (url) => {
    const amt = Number(new URL(url).searchParams.get("amount"));
    const sol = amt / 1e9;
    const impact = sol * 0.001;
    return new Response(JSON.stringify({ inAmount: String(amt), outAmount: String(Math.floor(amt * rate * (1 - impact))), priceImpactPct: String(impact) }), { status: 200 });
  };
  const z = await findSafeSize(ev, policy, { fetch: fakeJup, now: () => fx.recordedAt, retries: 0 });
  assert.equal(z.safeAmount, 8); // 16 SOL -> 1.6% impact, over the 1% warn line
  assert.equal(z.capped, false);
  assert.deepEqual(z.probes.map((p) => p.amount), [2, 4, 8, 16]);
  assert.equal(z.probes[0].source, "jupiter_quote");
  assert.ok(ev.sources.some((s) => s.id === "jupiter_probe_1" && s.ok));
});

test("text report carries verdict, sources and Coingecko attribution", async () => {
  const { r } = await run("bonk");
  const t = formatReport(r);
  assert.match(t, /^PASS {2}2 SOL -> BONK/);
  assert.match(t, /cg_onchain_price +ok/);
  assert.match(t, /provided by Coingecko API/);
  assert.match(t, /₹/);
});

test("cache: a second check within a minute reuses Coingecko data and keeps the original fetch time", async () => {
  clearCache();
  const fx = loadFixture("bonk");
  const f = fixtureFetch(fx);
  let t = Date.parse(fx.recordedAt);
  const now = () => new Date(t).toISOString();
  const o = { fetch: f, now, retries: 0 };
  await gather({ from: "SOL", to: "BONK", amount: "2" }, o);
  const first = f.seen.length;
  t += 20000;
  const ev = await gather({ from: "SOL", to: "BONK", amount: "4" }, o);
  const again = f.seen.slice(first).map((s) => s.kind).sort();
  assert.deepEqual(again, ["quote", "rpc"]);
  const info = ev.sources.find((s) => s.id === "cg_token_info");
  assert.equal(info.cached, true);
  assert.equal(info.fetchedAt, fx.recordedAt);
  t += 61000;
  await gather({ from: "SOL", to: "BONK", amount: "4" }, o);
  assert.ok(f.seen.slice(first).filter((s) => s.kind === "info").length === 1, "refetches after expiry");
  clearCache();
});

test("no aggregate liquidity yet: falls back to the sum of the token's pools", async () => {
  const { r, fx } = await run("fresh", (k, j) => k === "price" && (j.data.attributes.total_reserve_in_usd = {}));
  const pools = fx.calls.find((c) => c.url.includes("/pools")).json.data;
  const sum = pools.reduce((s, p) => s + Number(p.attributes.reserve_in_usd), 0);
  const liq = r.checks.find((c) => c.id === "liquidity");
  assert.ok(Math.abs(liq.value - sum) < 1e-3);
  assert.deepEqual(liq.sources, ["cg_token_pools"]);
});
