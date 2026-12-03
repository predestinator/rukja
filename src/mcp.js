// Minimal MCP server over stdio (newline-delimited JSON-RPC), no SDK needed.
// Lets any MCP-capable agent call check_swap before it signs a Solana swap.
import { createInterface } from "node:readline";
import { checkSwap, DEFAULT_POLICY } from "./index.js";
import { formatReport } from "./format.js";

export const TOOL = {
  name: "check_swap",
  description:
    "Check a Solana swap before signing. Compares the Jupiter quote with Coingecko market prices, reads mint authorities and Token-2022 extensions from chain, and checks liquidity, holder concentration and market age. Returns PASS, WARN or BLOCK with every number tied to a source.",
  inputSchema: {
    type: "object",
    properties: {
      from: { type: "string", description: "Token you pay: symbol (SOL, USDC, ...) or mint address" },
      to: { type: "string", description: "Token you receive: symbol or mint address" },
      amount: { type: "string", description: "Amount of `from`, in whole tokens, e.g. \"1.5\"" },
      size: { type: "boolean", description: "Also find the largest trade size that stays inside the WARN limits" },
      policy: {
        type: "object",
        description: `Optional threshold overrides. Keys: ${Object.keys(DEFAULT_POLICY).join(", ")}`,
        additionalProperties: { type: "number" },
      },
    },
    required: ["from", "to", "amount"],
  },
};

export async function handle(msg, opts, check = checkSwap) {
  const { id, method, params } = msg;
  if (id === undefined) return null; // notification
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  switch (method) {
    case "initialize":
      return ok({
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "rukja", version: "0.1.0" },
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: [TOOL] });
    case "tools/call": {
      if (params?.name !== TOOL.name) {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } };
      }
      try {
        const a = params.arguments || {};
        const report = await check({ from: a.from, to: a.to, amount: String(a.amount), policy: a.policy || {}, size: Boolean(a.size) }, opts);
        return ok({ content: [{ type: "text", text: formatReport(report) }], structuredContent: report, isError: false });
      } catch (err) {
        return ok({ content: [{ type: "text", text: `rukja error: ${err.message}` }], isError: true });
      }
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
}

export function runMcp(opts) {
  const rl = createInterface({ input: process.stdin });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
      return;
    }
    const res = await handle(msg, opts);
    if (res) process.stdout.write(JSON.stringify(res) + "\n");
  });
  return new Promise((resolve) => rl.on("close", resolve));
}
