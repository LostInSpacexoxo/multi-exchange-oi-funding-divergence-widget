import {
  analyze,
  exchanges,
  normalize,
  validateExchanges,
  type Exchange,
  type Market,
} from './engine.js'
import { fetchMarket } from './markets.js'
export * from './engine.js'
export { fetchMarket }

export interface Options {
  exchanges?: readonly Exchange[]
  fixture?: boolean
  fetchMarket?: typeof fetchMarket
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

export async function snapshot(input: string, options: Options = {}) {
  const symbol = normalize(input)
  const venues = options.exchanges ?? exchanges
  validateExchanges(venues)
  const rows = await Promise.all(
    venues.map(async (exchange): Promise<Market> => {
      try {
        return options.fixture
          ? fixtureMarket(exchange, symbol)
          : await (options.fetchMarket ?? fetchMarket)(exchange, symbol)
      } catch {
        return { exchange, market: 'unavailable' }
      }
    }),
  )
  return {
    symbol,
    fixture: !!options.fixture,
    asOf: options.fixture ? '2026-01-01T00:00:00.000Z' : new Date().toISOString(),
    ...analyze(rows),
  }
}
export type Snapshot = Awaited<ReturnType<typeof snapshot>>
