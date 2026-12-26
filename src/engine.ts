export const exchanges = [
  'gateio',
  'kucoin',
  'coinbase',
  'hyperliquid',
  'kraken',
  'htx',
  'binance',
  'bybit',
  'okx',
  'bitget',
] as const
export type Exchange = (typeof exchanges)[number]
export type Market = {
  exchange: Exchange
  market: 'perp' | 'spot' | 'unavailable'
  instrument?: string
  mark?: number | null
  index?: number | null
  last?: number | null
  volumeUsd?: number | null
  oiUsd?: number | null
  fundingRate?: number | null
  intervalHours?: number | null
}
export function normalize(symbol: string) {
  const pair = symbol.trim().toUpperCase()
  if (!/^[A-Z0-9]{1,16}\/(USDT|USDC|USD)$/.test(pair))
    throw Error('Expected BASE/USDT, BASE/USDC or BASE/USD')
  return pair
}
export function validateExchanges(names: readonly string[]): asserts names is readonly Exchange[] {
  if (
    !names.length ||
    new Set(names).size !== names.length ||
    names.some((n) => !exchanges.includes(n as Exchange))
  )
    throw Error('Expected distinct exchanges from ' + exchanges.join(', '))
}

const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
export type Regime = 'crowded-long' | 'crowded-short' | 'balanced' | 'divergent'
export function analyze(markets: readonly Market[]) {
  const normalized = markets.map((m) => {
    const perp = m.market === 'perp'
    const oi = perp && valid(m.oiUsd) && m.oiUsd >= 0 ? m.oiUsd : null
    const hours = m.intervalHours === undefined ? 8 : m.intervalHours
    const rate =
      perp && valid(m.fundingRate) && valid(hours) && hours > 0 ? (m.fundingRate * 8) / hours : null
    return { ...m, oiUsd: oi, rate8h: valid(rate) ? rate : null }
  })
  const rates = normalized
    .map((m) => m.rate8h)
    .filter(valid)
    .sort((a, b) => a - b)
  const n = rates.length
  const medianRate8h = n ? (rates[Math.floor((n - 1) / 2)]! + rates[Math.floor(n / 2)]!) / 2 : null
  const mean = rates.reduce((a, b) => a + b, 0) / n
  const sigma = Math.sqrt(rates.reduce((s, r) => s + (r - mean) ** 2, 0) / n)
  let totalOiUsd = 0,
    weightedOiUsd = 0,
    sum = 0
  for (const { oiUsd, rate8h } of normalized) {
    totalOiUsd += oiUsd ?? 0
    if (oiUsd && rate8h !== null) {
      weightedOiUsd += oiUsd
      sum += oiUsd * rate8h
    }
  }
  const weightedRate8h = weightedOiUsd ? sum / weightedOiUsd : null
  const rows = normalized.map((m) => {
    const sharePct = totalOiUsd && m.oiUsd !== null ? (100 * m.oiUsd) / totalOiUsd : null
    const r = m.rate8h
    const zScore = r === null ? null : sigma ? (r - mean) / sigma : 0
    const alerts: string[] = []
    if (r !== null && (sharePct ?? 0) >= 20) {
      if (medianRate8h !== null && r * medianRate8h < 0) alerts.push('opposite')
      if (Math.abs(r) >= 0.0005 || Math.abs(zScore!) >= 2) alerts.push('extreme')
    }
    return {
      ...m,
      sharePct,
      annualizedPct: r === null ? null : r * 109500,
      zScore,
      spread8h: r !== null && medianRate8h !== null ? r - medianRate8h : null,
      alerts,
    }
  })
  const split = n >= 2 && rates[0]! <= -0.0001 && rates[n - 1]! >= 0.0001
  const regime: Regime =
    split || rows.some((r) => r.alerts.includes('opposite'))
      ? 'divergent'
      : (weightedRate8h ?? 0) >= 0.0002
        ? 'crowded-long'
        : (weightedRate8h ?? 0) <= -0.0002
          ? 'crowded-short'
          : 'balanced'
  return {
    totalOiUsd,
    weightedOiUsd,
    weightedRate8h,
    annualizedPct: weightedRate8h === null ? null : weightedRate8h * 109500,
    medianRate8h,
    regime,
    rows,
  }
}

function cell(value: unknown) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const str = String(value)
  const safe = /^\s*[=+@-]|^[\t\r\n]/.test(str) ? "'" + str : str
  return '"' + safe.replaceAll('"', '""') + '"'
}
export function csv(s: ReturnType<typeof analyze> & { symbol?: string }) {
  const fields = [
    'exchange',
    'market',
    'instrument',
    'mark',
    'index',
    'last',
    'volumeUsd',
    'oiUsd',
    'fundingRate',
    'intervalHours',
    'rate8h',
    'annualizedPct',
    'sharePct',
    'spread8h',
    'zScore',
    'alerts',
  ] as const
  return [
    ['symbol', ...fields].join(','),
    ...s.rows.map((r) => [s.symbol, ...fields.map((k) => r[k])].map(cell).join(',')),
  ].join('\r\n')
}

export function fixtureMarket(exchange: Exchange, symbol: string): Market {
  const i = exchanges.indexOf(exchange)
  const mark =
    ({ BTC: 65000, ETH: 3200, SOL: 150 } as Record<string, number>)[symbol.split('/')[0]!] ?? 10
  const oiUsd = [8, 6, 3, 7, 4, 5, 30, 18, 12, 7][i]! * mark * 1000
  return {
    exchange,
    market: 'perp',
    instrument: symbol,
    mark,
    index: mark * 0.9999,
    volumeUsd: oiUsd * 1.8,
    oiUsd,
    fundingRate: [1.2, 1.4, 0.8, 2, -0.4, 1, -6.5, 2.4, 1.6, 1.2][i]! / 10000,
    intervalHours: 8,
  }
}
