#!/usr/bin/env node
// rukja: check a Solana swap before you sign it.
import { checkSwap, DEFAULT_POLICY } from "../src/index.js";
import { formatReport } from "../src/format.js";
import { runMcp } from "../src/mcp.js";

const HELP = `rukja: pre-swap risk check for Solana, grounded in Coingecko data

Usage:
  rukja check <from> <to> <amount> [--size] [--json] [--policy key=value ...]
                                 --size probes Jupiter to find the largest trade inside your WARN limits
  rukja mcp                      run as an MCP server over stdio (tool: check_swap)
  rukja policy                   print default thresholds

<from>/<to> are symbols (SOL, USDC, USDT, JUP, BONK, WIF, PYUSD) or mint addresses.
Exit codes: 0 PASS, 1 WARN, 2 BLOCK, 3 error.

Env (all optional):
  COINGECKO_API_KEY   use a key instead of the keyless public API
  COINGECKO_PLAN      "demo" for a Demo key; anything else means a paid/Analyst key
  SOLANA_RPC_URL      default https://solana-rpc.publicnode.com
  JUPITER_BASE        default https://lite-api.jup.ag/swap/v1`;

function opts() {
  return {
    cgKey: process.env.COINGECKO_API_KEY || undefined,
    cgPlan: process.env.COINGECKO_PLAN || undefined,
    rpcUrl: process.env.SOLANA_RPC_URL || undefined,
    jupBase: process.env.JUPITER_BASE || undefined,
  };
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help") return console.log(HELP), 0;
  if (cmd === "policy") return console.log(JSON.stringify(DEFAULT_POLICY, null, 2)), 0;
  if (cmd === "mcp") return runMcp(opts());
  if (cmd !== "check") throw new Error(`Unknown command: ${cmd}\n\n${HELP}`);

  const pos = [];
  const policy = {};
  let json = false;
  let size = false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--json") json = true;
    else if (rest[i] === "--size") size = true;
    else if (rest[i] === "--policy") {
      const [k, v] = String(rest[++i] || "").split("=");
      policy[k] = v;
    } else pos.push(rest[i]);
  }
  if (pos.length !== 3) throw new Error("check needs <from> <to> <amount>");
  const [from, to, amount] = pos;
  const report = await checkSwap({ from, to, amount, policy, size }, opts());
  console.log(json ? JSON.stringify(report, null, 2) : formatReport(report, { color: process.stdout.isTTY || process.env.RUKJA_COLOR === "1" }));
  return { PASS: 0, WARN: 1, BLOCK: 2 }[report.verdict];
}

main(process.argv.slice(2)).then(
  (code) => {
    if (typeof code === "number") process.exitCode = code;
  },
  (err) => {
    console.error(`rukja: ${err.message}`);
    process.exitCode = 3;
  },
);
