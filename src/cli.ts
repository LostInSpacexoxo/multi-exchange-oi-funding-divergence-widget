#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { once } from 'node:events'
import {
  snapshot,
  normalize,
  validateExchanges,
  csv,
  createWidgetServer,
  notice,
  planOrder,
  cancelOwned,
  type Snapshot,
} from './index.js'

const help = `multi-exchange-oi-funding-divergence-widget 0.1.0

  snapshot --symbol BTC/USDT [--exchanges gateio,binance] [--json|--csv|--table] [--fixture]
  crowding --symbols BTC/USDT,ETH/USDT,SOL/USDT [--json|--table] [--fixture]
  serve [--port 4181] [--symbol BTC/USDT] [--fixture]
  plan-order --exchange bybit --symbol BTC/USDT --side sell --notional-usd 50 [--fixture|--live]
  cancel-order --exchange bybit --order-id ID [--live]

Orders and cancellations are dry runs by default. See README for required credentials and caps.
${notice}`

function table(data: Record<string, string>[]) {
  const keys = Object.keys(data[0]!)
  const rows = [keys, ...data.map((r) => keys.map((k) => r[k]!))]
  const widths = keys.map((_, i) => Math.max(...rows.map((r) => r[i]!.length)))
  console.log(
    rows
      .map((r) =>
        r
          .map((v, i) => v.padEnd(widths[i]!))
          .join('  ')
          .trimEnd(),
      )
      .join('\n'),
  )
}
const percent = (value: number | null, scale = 100) =>
  value === null ? '—' : (value * scale).toFixed(4) + '%'
const summary = (s: Snapshot) => ({
  Symbol: s.symbol,
  Regime: s.weightedRate8h === null ? 'no coverage' : s.regime,
  'OI USD': s.totalOiUsd.toFixed(0),
  '8h funding': percent(s.weightedRate8h),
  Annualized: percent(s.annualizedPct, 1),
  Alerts: String(s.rows.filter((r) => r.alerts.length).length),
})
function json(value: unknown) {
  console.log(JSON.stringify(value, null, 2))
}
function parse() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        symbol: { type: 'string' },
        symbols: { type: 'string' },
        exchanges: { type: 'string' },
        exchange: { type: 'string' },
        port: { type: 'string' },
        side: { type: 'string' },
        'notional-usd': { type: 'string' },
        'order-id': { type: 'string' },
        fixture: { type: 'boolean' },
        live: { type: 'boolean' },
        json: { type: 'boolean' },
        csv: { type: 'boolean' },
        table: { type: 'boolean' },
      },
    })
  } catch {
    throw Error('Invalid arguments. See --help')
  }
}
async function run() {
  const { values: v, positionals } = parse()
  const [command] = positionals
  if (v.help || !process.argv.slice(2).length) return console.log(help)
  if (v.live) console.error(notice)
  const allowed = new Map([
    ['snapshot', ['symbol', 'exchanges', 'json', 'csv', 'table', 'fixture']],
    ['crowding', ['symbols', 'json', 'table', 'fixture']],
    ['serve', ['port', 'symbol', 'fixture']],
    ['plan-order', ['exchange', 'symbol', 'side', 'notional-usd', 'fixture', 'live']],
    ['cancel-order', ['exchange', 'order-id', 'live']],
  ])
  if (
    positionals.length !== 1 ||
    !command ||
    !allowed.has(command) ||
    Object.keys(v).some((k) => !allowed.get(command)!.includes(k)) ||
    [v.csv, v.json, v.table].filter(Boolean).length > 1
  )
    throw Error('Invalid command or flags. See --help')
  const symbol = v.symbol ?? 'BTC/USDT'
  const fixture = v.fixture
  switch (command) {
    case 'serve': {
      const server = createWidgetServer({ symbol, fixture })
      const port = Number(v.port ?? 4181)
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port')
      server.listen(port, '127.0.0.1')
      await once(server, 'listening')
      return console.log('http://127.0.0.1:' + port + '/embed.html' + (fixture ? ' (fixture)' : ''))
    }
    case 'snapshot': {
      const venues = v.exchanges?.split(',')
      if (venues) validateExchanges(venues)
      const s = await snapshot(symbol, { fixture, exchanges: venues })
      if (v.json) return json(s)
      if (v.csv) return console.log(csv(s))
      if (fixture) console.log('Fixture')
      table([summary(s)])
      return table(
        s.rows.map((r) => ({
          Exchange: r.exchange,
          Market: r.market,
          'OI USD': r.oiUsd?.toFixed(0) ?? '—',
          Share: percent(r.sharePct, 1),
          '8h funding': percent(r.rate8h),
          Spread: percent(r.spread8h),
          Z: r.zScore?.toFixed(2) ?? '—',
          Alerts: r.alerts.join(','),
        })),
      )
    }
    case 'crowding': {
      const symbols = (v.symbols ?? 'BTC/USDT,ETH/USDT,SOL/USDT').split(',').map(normalize)
      const results = []
      for (const pair of symbols) results.push(await snapshot(pair, { fixture }))
      if (v.json)
        return json(
          results.map(({ rows, ...stats }) => ({
            ...stats,
            alerts: rows
              .filter((r) => r.alerts.length)
              .map((r) => ({ exchange: r.exchange, alerts: r.alerts })),
          })),
        )
      if (fixture) console.log('Fixture')
      return table(results.map(summary))
    }
    case 'plan-order':
    case 'cancel-order': {
      const names = [v.exchange ?? '']
      validateExchanges(names)
      const exchange = names[0]!
      if (command === 'cancel-order')
        return json(await cancelOwned(exchange, v['order-id'] ?? '', v.live))
      if (!v.symbol || (v.side !== 'buy' && v.side !== 'sell'))
        throw Error('Provide --symbol and --side buy or sell')
      return json(
        await planOrder({
          exchange,
          symbol,
          side: v.side,
          notionalUsd: Number(v['notional-usd']),
          live: v.live,
          fixture,
        }),
      )
    }
  }
}
run().catch((e: unknown) => {
  console.error(e instanceof Error && e.constructor === Error ? e.message : 'Command failed')
  process.exitCode = 1
})
