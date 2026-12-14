# Submission: Rukja

Long Tail hackathon (Coingecko API x Superteam). Track: **Trading & Financial Markets**.
Listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/
Deadline: 15 Dec 2026, 23:59 UTC (16 Dec, 05:29 IST).

Answers to the form, in order.

## 1. Public GitHub repository

https://github.com/predestinator/rukja

## 2. Demo video (up to 3 minutes)

https://github.com/predestinator/rukja/releases/download/v1.0.0/rukja-demo.mp4 (1:57, no login). Replace with the YouTube/Loom/X link if the form rejects it.

## 3. Project name and one-line pitch

**Rukja**: check a Solana swap before you sign it. It compares the Jupiter quote with Coingecko's market price, reads the token's mint account on Solana, and returns PASS, WARN or BLOCK with every number linked to its source. Runs as a web page, a CLI with exit codes for bots, and an MCP tool for AI agents.

## 4. What role does Coingecko API play in your project?

Coingecko is the reference the whole check is measured against.

- `onchain/simple/networks/solana/token_price` (with total reserve, 24h volume, market cap) gives the fair price of both tokens and the token's total DEX liquidity. Rukja compares Jupiter's quoted output with what these prices imply, flags quotes more than 1.5% under market and blocks them past 5%. The same liquidity figure drives the trade-size-vs-liquidity check and the safe-size search.
- `onchain/networks/solana/tokens/{address}/info` supplies the honeypot flag, top-10 holder share, GeckoTerminal score, and mint/freeze authority flags, which Rukja cross-checks against the chain and reports any mismatch.
- `onchain/networks/solana/tokens/{address}/pools` gives pool creation times (market age) and the deepest pool. For tokens minutes old, where the aggregate liquidity is not computed yet, Rukja sums these pools instead.
- `simple/price` (USDC in USD and INR) converts every amount to rupees.

It works keyless out of the box and switches to the Demo or Analyst key (pro-api) when one is set. Keys stay in headers and never appear in reports. A 60-second cache keeps re-checks of the same token at different sizes from spending more of the rate limit. Data is attributed to Coingecko and GeckoTerminal next to the results.

## 5. How does your project use Solana?

- Reads each token's mint account from Solana mainnet (`getMultipleAccounts`, jsonParsed): mint and freeze authority, decimals, SPL Token vs Token-2022, and every Token-2022 extension. It blocks on a live freeze authority, permanent delegate, paused mint, non-transferable or default-frozen tokens, and warns on transfer fees and transfer hooks. Known issuers (Circle, Tether, Paxos, xStocks, Backpack Securities) are labelled instead of blocked.
- Gets the real route and output from Jupiter, Solana's DEX aggregator, and probes it at larger sizes to find the biggest trade inside the user's limits.
- Applies the Token-2022 scaled UI multiplier (used by tokenized stocks) before comparing prices.
- The web page connects Phantom or Solflare to read the SOL balance, and hands passing swaps to Jupiter. Rukja never signs.

## 6. Team members' X handles

@hoiltepahu

## 7. Feedback on building with Coingecko API (optional)

- The onchain token info endpoint is the most useful single call for risk work: authorities, honeypot flag, holder split and score in one response.
- For tokens a few minutes old, `total_reserve_in_usd` in the simple token price endpoint comes back empty while the pools endpoint already has reserves. Filling it from pools would save a fallback.
- It would help if the token info response said whether a token is Token-2022 and listed its extensions (transfer fee, permanent delegate, pausable). Today that needs a separate RPC call.
- Keyless limits are tight for anything interactive (one check is three onchain calls). The 60-second cache was needed for the demo to run without a key.
