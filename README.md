# Rukja

**Check a Solana swap before you sign it.**

*Rukja* (रुक जा) is Hindi for "hold on". You give it a swap: pay 2 SOL, get some token. It compares the Jupiter quote with Coingecko's market price, reads the token's mint account on Solana, checks liquidity, holder concentration and how old the market is, and answers **PASS**, **WARN** or **BLOCK**. Every number in the answer links to the API response it came from.

It runs three ways, all on the same code:

- a **web page** (static, no backend, nothing to install)
- a **CLI** with exit codes, so a trading bot or shell script can gate on it
- an **MCP server**, so an AI agent can call `check_swap` before it signs anything

Built for the Long Tail hackathon (Coingecko API x Superteam), Trading & Financial Markets track. New project, started 3 Dec 2026.

| PASS: 2 SOL into BONK | WARN: tokenized stock (NVDAx) | BLOCK: 200 SOL into a token minutes old |
|---|---|---|
| ![](media/01-pass-bonk.png) | ![](media/02-warn-tokenized-stock.png) | ![](media/03-block-new-token.png) |

![CLI and MCP](media/04-cli.png)

## Demo

A 1 minute 57 second screen recording with captions: a PASS on BONK, a WARN on a tokenized stock, a BLOCK on a token minutes old, then the CLI and the MCP tool.

- Video: https://github.com/predestinator/rukja/releases/download/v1.0.0/rukja-demo.mp4 (release asset, no login needed)
- Run it yourself in 30 seconds, no key and no install: `git clone https://github.com/predestinator/rukja && cd rukja && node bin/rukja.js check SOL BONK 2`
- Web page: `npm run serve`, then open http://localhost:4321

## Why

Long-tail tokens on Solana are where people lose money, and they lose it in a few repeat ways:

- the token has a live **freeze authority**, so the deployer can freeze your account after you buy
- it is a Token-2022 mint with a **transfer fee**, a **permanent delegate** that can take tokens back, or a **pause** switch
- the pool is thin, so a "small" trade moves the price 20%
- the route gives you far less than the market price
- the market is ten minutes old and three wallets hold most of the supply

Wallets show some of this, spread over different screens. Rukja puts it in one answer, before you sign, with the limits set by you. It also tells you how big a trade can get before it crosses those limits.

Tokenized stocks (xStocks, Backpack Securities) are now on the same DEXes. They have freeze, pause and clawback keys by design. Rukja recognises the issuer and says so with a WARN, instead of either blocking them or waving them through. It also applies their Token-2022 UI multiplier when comparing prices, which a naive check gets wrong.

Amounts are shown in USD and INR, because a lot of people trading these tokens think in rupees.

## Quick start

Needs Node 18 or newer. No dependencies.

```bash
git clone https://github.com/predestinator/rukja && cd rukja
node bin/rukja.js check SOL BONK 2
node bin/rukja.js check SOL <mint-address> 0.5 --size
```

No API key needed: it uses the keyless Coingecko API by default. For higher limits, copy `.env.example` to `.env`, add a Coingecko Demo or Analyst key, and export it (`set -a; . ./.env; set +a`).

Web page:

```bash
npm run serve        # then open http://localhost:4321
```

### CLI

```
rukja check <from> <to> <amount> [--size] [--json] [--policy key=value ...]
rukja mcp
rukja policy
```

`<from>` and `<to>` are symbols (SOL, USDC, USDT, JUP, BONK, WIF, PYUSD) or mint addresses. Exit code is 0 for PASS, 1 for WARN, 2 for BLOCK, 3 for errors, so a bot can do:

```bash
node bin/rukja.js check SOL "$MINT" "$AMOUNT" --policy blockImpactPct=2 && ./do-the-swap.sh
```

`--size` asks Jupiter for quotes at doubling sizes and reports the largest one that stays inside your WARN limits. `--json` prints the full report, including every source URL and fetch time.

### MCP (for agents)

```json
{
  "mcpServers": {
    "rukja": { "command": "node", "args": ["/path/to/rukja/bin/rukja.js", "mcp"] }
  }
}
```

The server exposes one tool, `check_swap(from, to, amount, size?, policy?)`. It returns the text report plus the full JSON report as `structuredContent`, so an agent can read `verdict` and refuse to sign on BLOCK.

## What it checks

| Check | Source | Default limit |
|---|---|---|
| Quote vs market: Jupiter's output vs what Coingecko prices imply | Jupiter quote + Coingecko onchain token price | WARN at -1.5%, BLOCK at -5% (and WARN if the quote is 5% *better* than market: stale data) |
| Price impact of the route | Jupiter quote | WARN 1%, BLOCK 5% |
| Total DEX liquidity | Coingecko onchain token price (`total_reserve_in_usd`) | WARN under $50k |
| Trade size vs liquidity | same | WARN 1%, BLOCK 10% |
| Freeze authority | Solana mint account | BLOCK if live, unless a known issuer |
| Mint authority | Solana mint account, cross-checked with Coingecko token info | WARN if live |
| Token-2022 extensions: permanent delegate, pausable (and paused), transfer fee, transfer hook, non-transferable, default-frozen accounts, scaled UI amount | Solana mint account | BLOCK or WARN per extension |
| Honeypot flag | Coingecko token info | BLOCK if flagged |
| Top-10 holder share | Coingecko token info | WARN above 50% |
| GeckoTerminal score | Coingecko token info | WARN under 30 |
| Market age | Coingecko token pools | WARN under 24h |
| Safe size (optional) | Jupiter quotes at 2x, 4x, ... | largest size inside WARN limits |

Every limit can be changed from the CLI (`--policy`), the web page (Limits) or the MCP call.

If a source fails, the check says "Could not verify" and the verdict is at least WARN. Rukja never passes a trade it could not check.

## How Coingecko API is used

Coingecko data drives four of the checks and the sizing:

- **`/onchain/simple/networks/solana/token_price/{addresses}`** with `include_total_reserve_in_usd`, `include_24hr_vol`, `include_market_cap`: the fair price for both sides of the swap and total DEX liquidity for the token. This is the baseline the Jupiter quote is measured against.
- **`/onchain/networks/solana/tokens/{address}/info`**: mint and freeze authority flags (cross-checked against the chain), honeypot flag, holder distribution, GeckoTerminal score.
- **`/onchain/networks/solana/tokens/{address}/pools`**: pool creation times and the deepest pool, for the market-age check.
- **`/simple/price?ids=usd-coin&vs_currencies=usd,inr`**: the USD to INR rate for rupee amounts.

With a key, calls go to `pro-api.coingecko.com/api/v3/onchain/...` (Analyst) or `api.coingecko.com/api/v3/onchain/...` (Demo). Without one, they go to the keyless endpoints (`api.geckoterminal.com/api/v2/...`), which serve the same data. Keys are sent in headers only and never appear in a report.

Responses are cached for 60 seconds, so checking the same token at a different size does not spend more of the rate limit. Cached sources keep their original fetch time.

Data shown in the app is attributed to Coingecko and GeckoTerminal next to the results, following the attribution guide.

## How Solana is used

- **Mint accounts, read from mainnet** with `getMultipleAccounts` (jsonParsed): mint authority, freeze authority, decimals, owner program (SPL Token or Token-2022) and every Token-2022 extension. This is the primary source for authority checks; Coingecko's flags are a cross-check and any disagreement is shown.
- **Jupiter quotes**: the actual route and output amount the user would get on Solana DEXes, plus the router's price impact.
- **Wallet**: on the web page, "Use wallet balance" connects Phantom or Solflare and reads the SOL balance with `getBalance` to fill the amount. Rukja never asks to sign.
- **Hand-off**: when a check passes or warns, the page links to the same swap on Jupiter.

## Tests

```bash
npm test          # 29 offline tests, recorded API responses in test/fixtures
npm run test:live # one test against the real APIs
```

The offline tests replay real responses for BONK, USDC, NVDAx and a token a few minutes old, then edit them to cover each risk: live freeze authority, transfer fees of 2% and 10%, a paused mint, an unknown permanent delegate, a honeypot flag, quotes 3% and 10% under market, a source going down, and a paid key that must not leak into the report. The quote-gap test recomputes the number by hand from the raw responses.

## Files

```
src/data.js       fetches Coingecko, Solana RPC and Jupiter; records each source
src/evaluate.js   pure scoring: data in, checks and verdict out
src/size.js       safe-size probing
src/policy.js     default limits
src/tokens.js     known mints and known issuers
src/mcp.js        MCP server over stdio
src/format.js     text report
bin/rukja.js      CLI
docs/             static web page (docs/lib is a copy of src, made by npm run build:web)
test/             node:test suites and fixtures
```

## Limits

- Keyless Coingecko allows only a few calls a minute. One check uses three onchain calls and one price call. Use a key for anything beyond a few checks.
- Jupiter's `priceImpactPct` is 0 on some routes (for example RFQ market makers). The quote-gap check against Coingecko catches what the impact number misses.
- For scaled-UI tokens Rukja uses the multiplier in force now. Right after a multiplier change, Coingecko's price can lag by a fraction of a percent.
- The known-issuer list is short and hand-made (Circle, Tether, Paxos, xStocks, Backpack Securities). Unknown issuers get BLOCK on freeze authority, which is the safe default.
- It is a check, not advice. It does not sign or send transactions.

## Credits

Market and onchain data: [Coingecko API](https://www.coingecko.com/en/api?utm_source=rukja&utm_medium=referral) and [GeckoTerminal](https://www.geckoterminal.com?utm_source=rukja&utm_medium=referral). Quotes: Jupiter. Chain data: Solana mainnet RPC.

MIT licence.
