import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { handle, TOOL } from "../src/mcp.js";

const fakeReport = { verdict: "BLOCK", summary: "BLOCK: Freeze authority.", trade: { amountIn: 1, from: "SOL", to: "X" }, checks: [], sources: [], mode: "keyless" };

test("MCP: initialize, list, call, errors", async () => {
  const init = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(init.result.serverInfo.name, "rukja");
  assert.equal(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  const list = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(list.result.tools.map((t) => t.name), ["check_swap"]);
  assert.deepEqual(TOOL.inputSchema.required, ["from", "to", "amount"]);

  let got;
  const call = await handle(
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "check_swap", arguments: { from: "SOL", to: "X", amount: 1, size: true } } },
    {},
    async (args) => ((got = args), fakeReport),
  );
  assert.deepEqual(got, { from: "SOL", to: "X", amount: "1", policy: {}, size: true });
  assert.equal(call.result.structuredContent.verdict, "BLOCK");
  assert.match(call.result.content[0].text, /^BLOCK/);

  const bad = await handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "x" } });
  assert.equal(bad.error.code, -32602);
  const err = await handle({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "check_swap", arguments: {} } }, {}, async () => {
    throw new Error("boom");
  });
  assert.equal(err.result.isError, true);
  assert.equal((await handle({ jsonrpc: "2.0", id: 6, method: "nope" })).error.code, -32601);
});

test("MCP: stdio server answers line-delimited JSON-RPC", async () => {
  const p = spawn(process.execPath, [new URL("../bin/rukja.js", import.meta.url).pathname, "mcp"]);
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n');
  p.stdin.write("not json\n");
  p.stdin.write('{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n');
  p.stdin.end();
  await new Promise((r) => p.on("close", r));
  const lines = out.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.ok(lines.some((l) => l.error?.code === -32700));
  assert.ok(lines.some((l) => l.result?.tools?.[0]?.name === "check_swap"));
});

test("CLI: help and bad input exit codes", async () => {
  const run = (args) =>
    new Promise((resolve) => {
      const p = spawn(process.execPath, [new URL("../bin/rukja.js", import.meta.url).pathname, ...args]);
      let o = "";
      p.stdout.on("data", (d) => (o += d));
      p.stderr.on("data", (d) => (o += d));
      p.on("close", (code) => resolve({ code, o }));
    });
  const h = await run(["--help"]);
  assert.equal(h.code, 0);
  assert.match(h.o, /Exit codes: 0 PASS, 1 WARN, 2 BLOCK/);
  const bad = await run(["check", "SOL", "DOGE", "1"]);
  assert.equal(bad.code, 3);
  assert.match(bad.o, /Unknown token/);
});
