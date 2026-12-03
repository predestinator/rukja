import { readFileSync } from "node:fs";

export function loadFixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
}

// Serves recorded responses. Matches HTTP calls by path+query (any host), RPC by method.
// `patch(kind, json)` lets a test edit a response; kind is one of
// price, info, pools, fx, rpc, quote.
export function fixtureFetch(fx, patch = () => {}, { fail = [] } = {}) {
  const seen = [];
  const kindOf = (url, body) => {
    if (body?.method) return "rpc";
    if (url.includes("/token_price/")) return "price";
    if (url.includes("/info")) return "info";
    if (url.includes("/pools")) return "pools";
    if (url.includes("/simple/price")) return "fx";
    if (url.includes("/quote")) return "quote";
    return "unknown";
  };
  const byKind = {};
  for (const c of fx.calls) byKind[kindOf(c.url, c.body)] = c;
  const fetchFn = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    const kind = kindOf(url, body);
    seen.push({ url, kind, headers: init.headers || {} });
    if (fail.includes(kind)) return new Response("{}", { status: 500 });
    const c = byKind[kind];
    if (!c) return new Response("{}", { status: 404 });
    const json = structuredClone(c.json);
    patch(kind, json);
    return new Response(JSON.stringify(json), { status: 200, headers: { "content-type": "application/json" } });
  };
  fetchFn.seen = seen;
  return fetchFn;
}

export function optsFor(fx, fetchFn, extra = {}) {
  return { fetch: fetchFn, now: () => fx.recordedAt, retries: 0, cacheMs: 0, ...extra };
}
