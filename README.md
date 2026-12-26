# multi-exchange-oi-funding-divergence-widget

```sh
npm install multi-exchange-oi-funding-divergence-widget
npx multi-exchange-oi-funding-divergence-widget serve --port 4181 --fixture
```

Open [the demo](http://127.0.0.1:4181/embed.html) to compare open interest (OI), funding and crowding across ten exchanges. The fixture runs offline. Omit `--fixture` for current public market data without API keys.

> **Hyperliquid referral and 0.1% builder fee**
>
> On the first trading action per client, the Hyperliquid SDK attempts to set the [SIEBLY referral](https://app.hyperliquid.xyz/join/SIEBLY). It includes its **0.1% builder fee** on orders when approval is confirmed. With a main wallet the SDK may request approval automatically. Use an API wallet and review the [SDK behavior](https://github.com/sieblyio/hyperliquid-api#referral--builder-codes-4-fee-discount) and [builder rules](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/builder-codes) before enabling live orders. Public reads, fixtures and dry runs do not sign anything.

### Install from GitHub

```sh
npm install github:LostInSpacexoxo/multi-exchange-oi-funding-divergence-widget
npx multi-exchange-oi-funding-divergence-widget --help
```

Use Node.js 22.14 or newer for the CLI and Node library. Use a current Node 24 release for development. The browser build has no runtime dependencies.

## Embed

Run the server above. Choose one of the following patterns. For a public page, point the script, frame and data URLs at a trusted HTTPS host serving the same routes. A loopback URL always refers to the visitor's computer.

**Automatic script mount**

```html
<div data-siebly-oi-funding-widget data-symbol="BTC/USDT" data-theme="dark" data-compact></div>
<script defer src="http://127.0.0.1:4181/widget.js"></script>
```

**Explicit script mount**

```html
<div id="meter"></div>
<script src="http://127.0.0.1:4181/widget.js"></script>
<script>
  const meter = window.SieblyOiFundingWidget.mount('#meter', {
    symbol: 'ETH/USDT',
    endpoint: 'http://127.0.0.1:4181/api/divergence',
    theme: 'light',
    compact: false,
    pollMs: 15000
  })
</script>
```

**Iframe**

```html
<iframe
  title="BTC open interest and funding"
  src="http://127.0.0.1:4181/embed.html?symbol=BTC%2FUSDT&amp;theme=dark&amp;compact=1"
  width="100%" height="800" style="border:0">
</iframe>
```

For browser ESM, import `mount` from `multi-exchange-oi-funding-divergence-widget/widget` in a bundler or serve `dist/widget.mjs` as a module. The classic script uses its own origin for the data feed. ESM uses the page origin by default. Override with `endpoint` or `data-endpoint`. The client polls every 15 seconds after each response, with a five-second minimum. Set `pollMs: 0` for a single fetch. Call `meter.refresh()` to fetch again and `meter.destroy()` on unmount. Failed refreshes leave the last reading visible with a warning.

The CLI binds to `127.0.0.1`. Its CORS-enabled, read-only routes are `/health`, `/widget.js`, `/`, `/embed.html` and `/api/divergence?symbol=BTC/USDT`. Requests for the same pair share results for ten seconds. The browser receives public data only. Private actions are available solely through the Node library and CLI. You can also open `demo/index.html` locally while the server runs on port 4181.

## CLI

```sh
npx multi-exchange-oi-funding-divergence-widget snapshot --symbol BTC/USDT --exchanges binance,bybit,okx --table --fixture
npx multi-exchange-oi-funding-divergence-widget snapshot --symbol BTC/USDT --json --fixture
npx multi-exchange-oi-funding-divergence-widget snapshot --symbol BTC/USDT --csv --fixture
npx multi-exchange-oi-funding-divergence-widget crowding --symbols BTC/USDT,ETH/USDT,SOL/USDT --table --fixture
npx multi-exchange-oi-funding-divergence-widget serve --port 4181 --symbol ETH/USDT --fixture
npx multi-exchange-oi-funding-divergence-widget plan-order --exchange bybit --symbol BTC/USDT --side sell --notional-usd 50 --fixture
```

Both reporting commands default to tables and accept `--json`. Snapshot CSV quotes string fields and guards spreadsheet formula prefixes. The alerts count is the number of flagged venues.

**Fixture output from the three-venue snapshot above**

```text
Fixture
Symbol    Regime     OI USD      8h funding  Annualized  Alerts
BTC/USDT  divergent  3900000000  -0.0221%    -24.1995%   1
Exchange  Market  OI USD      Share     8h funding  Spread    Z      Alerts
binance   perp    1950000000  50.0000%  -0.0650%    -0.0810%  -1.41  opposite,extreme
bybit     perp    1170000000  30.0000%  0.0240%     0.0080%   0.80
okx       perp    780000000   20.0000%  0.0160%     0.0000%   0.61
```

## Node ESM and interpretation

```ts
import { snapshot, type Snapshot } from 'multi-exchange-oi-funding-divergence-widget'

const report: Snapshot = await snapshot('BTC/USDT', {
  exchanges: ['bybit', 'binance', 'okx'],
  fixture: true
})
console.log(report.weightedRate8h, report.annualizedPct, report.regime)
console.table(report.rows)
```

Use `fetchMarket(exchange, symbol)` for one public read, `analyze(markets)` for existing observations, `csv(report)` for export and `createWidgetServer({ fixture: true })` for an unbound Node HTTP server.

- Symbols accept USD, USDC and USDT as dollar equivalents. The adapters choose each venue's linear perpetual for the base asset. Check `instrument` for the actual market. Stablecoin deviations and currency conversion costs are excluded. OI and 24-hour volume are USD estimates using venue notionals or quantities, contract sizes and prices.
- The adapters use venue-reported funding periods where available, with an eight-hour default and hourly inputs for [Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/funding), [Kraken linear perps](https://support.kraken.com/articles/4844359082772-linear-multi-collateral-derivatives-contract-specifications) and [Coinbase perpetuals](https://help.coinbase.com/en/derivatives/perpetual-futures/overview). Rates and spreads in JSON are fractions. Multiply a native rate by 8 and divide by its interval in hours to obtain `rate8h`.
- `sharePct` uses all reported perpetual OI. Weighted funding divides the sum of OI times `rate8h` by `weightedOiUsd`, counting only paired observations. Simple annualized percent multiplies the eight-hour rate by 3 × 365 × 100. Funding spreads use the unweighted median. Z-scores use the cross-sectional mean and population standard deviation, with zero for constant rates.
- A venue with at least 20% of OI gets an **opposite** badge if its rate and the median have opposite signs. **Extreme** requires that same share and either an absolute rate of at least 0.05% per eight hours or an absolute z-score of at least two.
- An opposite alert or simultaneous rates at or below −0.01% and at or above +0.01% gives `divergent`. Otherwise weighted rates of +0.02% or higher give `crowded-long`, −0.02% or lower give `crowded-short`, and the remainder is `balanced`. The gauge spans ±0.05%. These thresholds are descriptive heuristics.
- Missing perpetual data can produce partial rows, `spot` or `unavailable`. Spot contributes price and volume only. Coinbase uses public Advanced Trade perpetual listings and falls back to its public USD product. With no paired observations weighted funding is null and the meter shows **No coverage**. Check coverage before interpreting the regime. Venue snapshots are asynchronous and can mix indicative and last reported rates.

## Order safety

`plan-order` and the exported `planOrder()` prepare a single post-only limit. Choose the side yourself for a hedge or fade. A template can increase exposure. No signal trades automatically. Fixtures use illustrative base quantities. Without fixtures the planner reads public instrument metadata, rounds the limit to a tick and sizes down to a lot using the higher of the reference and limit price. A venue may still reject an order for minimum size, account mode, region or other rules.

Live submission requires **all** of the following.

1. Remove `--fixture` and explicitly add `--live` (library option `live: true`). The CLI displays the Hyperliquid notice on live paths.
2. Provide credentials through the environment. Use the uppercase exchange ID with `_API_KEY` and `_API_SECRET` suffixes. Coinbase takes a key name and PEM private key. KuCoin, OKX and Bitget also require `_API_PASSPHRASE`. Hyperliquid instead uses `HYPERLIQUID_ACCOUNT_ADDRESS` and `HYPERLIQUID_PRIVATE_KEY`. Never embed credentials in a page or CLI arguments.
3. Set all four limits to positive values at or below these hard ceilings.

| Variable | Maximum | Scope |
| --- | ---: | --- |
| `OI_MAX_ORDER_USD` | 100 | Single requested notional |
| `OI_MAX_SESSION_USD` | 250 | Current process plus other submissions in the last 30 minutes |
| `OI_MAX_DAILY_USD` | 500 | UTC calendar day |
| `OI_MAX_OPEN_ORDERS` | 5 | Integer count of open and pending journal entries |

The local journal at `~/.siebly-oi/orders.json` reserves requested notional before signing and stores an account identifier digest. Limits apply across venues sharing this journal. They cannot see unrelated orders, other machines or other OS users. Fees and execution differences are outside the notional calculation. Cancelling never refunds session or daily usage.

```sh
npx multi-exchange-oi-funding-divergence-widget cancel-order --exchange bybit --order-id "<owned-order-id>"
```

This previews a cancellation. A live cancellation requires `--live`, matching credentials and a confirmed owned ID. The library equivalent is `cancelOwned(exchange, orderId, live)`. A missing confirmation leaves capacity reserved. Fills and external cancellations are not polled. After a crash, stop other clients and compare journal entries with the venue's order history before manually reconciling pending or completed records or removing a stale lock. Retain the time and USD records for cap accounting. Never retry an uncertain submission blindly.

## SDKs

The Siebly SDKs are easy to use because their typed REST methods describe each request and response, handle exchange-specific signing and preserve broker, referral and builder attribution. They also provide WebSocket clients with reconnect support. This widget uses REST polling.

| Exchange ID | npm | GitHub |
| --- | --- | --- |
| gateio | [gateio-api](https://www.npmjs.com/package/gateio-api) | [source](https://github.com/sieblyio/gateio-api) |
| kucoin | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [source](https://github.com/sieblyio/kucoin-api) |
| coinbase | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [source](https://github.com/sieblyio/coinbase-api) |
| hyperliquid | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [source](https://github.com/sieblyio/hyperliquid-api) |
| kraken | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [source](https://github.com/sieblyio/kraken-api) |
| htx | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [source](https://github.com/sieblyio/htx-api) |
| binance | [binance](https://www.npmjs.com/package/binance) | [source](https://github.com/sieblyio/binance) |
| bybit | [bybit-api](https://www.npmjs.com/package/bybit-api) | [source](https://github.com/sieblyio/bybit-api) |
| okx | [okx-api](https://www.npmjs.com/package/okx-api) | [source](https://github.com/sieblyio/okx-api) |
| bitget | [bitget-api](https://www.npmjs.com/package/bitget-api) | [source](https://github.com/sieblyio/bitget-api) |

## Development

```sh
npm ci
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Offline tests intercept real SDK transports and generate disposable signing material in memory. Package verification requires npm registry access and `tar`. It checks the archive, installs it in a temporary directory, runs the CLI, imports both entry points and typechecks a consumer.

`npm run test:live` exits nonzero unless explicitly enabled with `RUN_LIVE_TESTS=1`. The enabled check contacts all ten venues for public BTC data, prints per-venue PASS/FAIL results and never submits orders. No telemetry or postinstall scripts.

[MIT license](LICENSE)
