import { checkSwap, DEFAULT_POLICY } from "./lib/index.js";

const $ = (s) => document.querySelector(s);
const f = $("#f");
const q = new URLSearchParams(location.search);
for (const k of ["from", "to", "amount"]) if (q.get(k)) f[k].value = q.get(k);

const LABELS = {
  warnQuoteGapPct: "Quote gap: warn at -%",
  blockQuoteGapPct: "Quote gap: block at -%",
  warnImpactPct: "Price impact: warn at %",
  blockImpactPct: "Price impact: block at %",
  warnTradeToLiquidityPct: "Trade / liquidity: warn at %",
  blockTradeToLiquidityPct: "Trade / liquidity: block at %",
  minLiquidityUsd: "Min liquidity, USD",
  maxTop10HolderPct: "Max top-10 holders %",
  minPoolAgeHours: "Min market age, hours",
  minGtScore: "Min GeckoTerminal score",
  blockTransferFeeBps: "Block transfer fee at bps",
};
$("#policy").innerHTML = Object.entries(DEFAULT_POLICY)
  .map(([k, v]) => `<label>${LABELS[k] || k}<input name="p_${k}" value="${v}" inputmode="decimal"></label>`)
  .join("");

document.querySelectorAll("[data-to]").forEach((b) =>
  b.addEventListener("click", () => {
    f.to.value = b.dataset.to;
    f.requestSubmit();
  }),
);

$("#fresh").addEventListener("click", async () => {
  const b = $("#fresh");
  b.disabled = true;
  try {
    const r = await fetch("https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1");
    const j = await r.json();
    // Prefer a pool that already has some liquidity, so the check has data to work with.
    const sol = j.data.filter((p) => p.relationships.quote_token.data.id === "solana_So11111111111111111111111111111111111111112");
    const pool = sol.find((p) => Number(p.attributes.reserve_in_usd) >= 5000) || sol[0];
    f.from.value = "SOL";
    f.to.value = (pool || j.data[0]).relationships.base_token.data.id.replace(/^solana_/, "");
    f.requestSubmit();
  } finally {
    b.disabled = false;
  }
});

$("#wallet").addEventListener("click", async () => {
  const w = window.phantom?.solana || window.solflare || window.solana;
  if (!w) return alert("No Solana wallet found. Install Phantom or Solflare, or type an amount.");
  const { publicKey } = await w.connect();
  const r = await fetch("https://solana-rpc.publicnode.com", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [publicKey.toString()] }),
  });
  const lamports = (await r.json()).result.value;
  // Leave 0.01 SOL for fees.
  f.from.value = "SOL";
  f.amount.value = String(Math.max(0, lamports / 1e9 - 0.01).toFixed(4));
  $("#wallet").textContent = `${publicKey.toString().slice(0, 4)}…${publicKey.toString().slice(-4)}`;
});

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const money = (x) => `$${x >= 100 ? Math.round(x).toLocaleString("en-US") : x.toFixed(2)}`;
const rupees = (x) => `₹${Math.round(x).toLocaleString("en-IN")}`;

f.addEventListener("submit", async (e) => {
  e.preventDefault();
  const go = $("#go");
  go.disabled = true;
  go.textContent = "Checking…";
  const policy = {};
  for (const k of Object.keys(DEFAULT_POLICY)) policy[k] = f[`p_${k}`].value;
  try {
    const r = await checkSwap({ from: f.from.value, to: f.to.value, amount: f.amount.value, policy, size: f.size.checked });
    render(r);
    history.replaceState(null, "", `?from=${encodeURIComponent(f.from.value)}&to=${encodeURIComponent(f.to.value)}&amount=${encodeURIComponent(f.amount.value)}`);
  } catch (err) {
    $("#out").hidden = false;
    $("#verdict").className = "v BLOCK";
    $("#verdict").textContent = err.message;
    for (const id of ["trade", "checks", "sizing", "actions", "sources"]) $("#" + id).innerHTML = "";
  } finally {
    go.disabled = false;
    go.textContent = "Check swap";
  }
});

function render(r) {
  const t = r.trade;
  const srcById = Object.fromEntries(r.sources.map((s) => [s.id, s]));
  $("#out").hidden = false;
  $("#verdict").className = `v ${r.verdict}`;
  $("#verdict").innerHTML = `<b>${r.verdict}</b> <span>${esc(r.summary.replace(/^\w+: /, ""))}</span>`;
  $("#trade").innerHTML =
    t.usd != null
      ? `${t.amountIn} ${esc(t.from)} → ${t.quoteOut != null ? fmt(t.quoteOut) : "?"} ${esc(t.to)} · worth ${money(t.usd)}${t.inr != null ? ` · ${rupees(t.inr)}` : ""}`
      : "";
  $("#checks").innerHTML = r.checks
    .map(
      (c) => `<li class="${c.status}"><span class="tag">${c.status}</span><div><b>${esc(c.title)}</b> ${esc(c.detail)}
      ${c.threshold ? `<small class="th">limit: ${esc(c.threshold)}</small>` : ""}
      <small class="src">${c.sources.map((id) => link(srcById[id], id)).join(" ")}</small></div></li>`,
    )
    .join("");
  const z = r.sizing;
  $("#sizing").innerHTML = z
    ? `<h3>Size</h3><p>${
        z.safeAmount != null
          ? `${z.capped ? "At least" : "Up to about"} <b>${z.safeAmount} ${esc(t.from)}</b> (${money(z.safeUsd)}${t.inr != null && t.usd ? `, ${rupees((z.safeUsd * t.inr) / t.usd)}` : ""}) stays inside your WARN limits.`
          : "No probed size stayed inside your WARN limits."
      }</p><table class="probes"><tr><th>${esc(t.from)}</th><th>impact</th><th>gap vs Coingecko</th><th></th></tr>${z.probes
        .map(
          (p) => `<tr class="${p.ok ? "ok" : "over"}"><td>${p.amount}</td><td>${p.impactPct.toFixed(2)}%</td><td>${p.gapPct.toFixed(2)}%</td><td>${link(srcById[p.source], p.ok ? "ok" : "over")}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const toMint = r.sources.length ? f.to.value : "";
  $("#actions").innerHTML =
    r.verdict === "BLOCK"
      ? `<p class="stop">Rukja would not sign this. Fix the blocking checks or change the size.</p>`
      : `<a class="jup" href="https://jup.ag/swap/${encodeURIComponent(f.from.value)}-${encodeURIComponent(toMint)}" target="_blank" rel="noopener">Open this swap in Jupiter →</a>`;
  $("#sources").innerHTML = r.sources
    .map(
      (s) => `<tr id="src-${s.id}"><td>${s.ok ? "ok" : "error"}</td><td>${esc(s.label)}</td><td>${s.url.startsWith("https://solana-rpc") ? "Solana RPC getMultipleAccounts" : `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.id)}</a>`}</td><td>${new Date(s.fetchedAt).toLocaleTimeString("en-IN")}${s.cached ? " (cached)" : ""}${s.error ? ` <span class="bad">${esc(s.error)}</span>` : ""}</td></tr>`,
    )
    .join("");
}

function link(s, text) {
  if (!s) return esc(text);
  return `<a href="#src-${s.id}" class="${s.ok ? "" : "bad"}">${esc(text)}</a>`;
}
function fmt(x) {
  if (x >= 1000) return Math.round(x).toLocaleString("en-US");
  if (x >= 1) return x.toFixed(4);
  return x.toPrecision(4);
}

if (q.get("to")) f.requestSubmit();
