// Records real API responses into test/fixtures so tests run offline.
// Usage: node scripts/record-fixtures.js <name> <from> <to> <amount>
import { writeFileSync } from "node:fs";
import { gather } from "../src/data.js";

const [name, from, to, amount] = process.argv.slice(2);
const calls = [];
const recFetch = async (url, init) => {
  const res = await fetch(url, init);
  const text = await res.text();
  calls.push({ url, method: init?.method || "GET", body: init?.body ? JSON.parse(init.body) : undefined, status: res.status, json: JSON.parse(text) });
  return new Response(text, { status: res.status, headers: { "content-type": "application/json" } });
};
const ev = await gather({ from, to, amount }, { fetch: recFetch });
writeFileSync(`test/fixtures/${name}.json`, JSON.stringify({ recordedAt: ev.generatedAt, from, to, amount, calls }, null, 1));
console.log(`saved ${calls.length} calls to test/fixtures/${name}.json`);
