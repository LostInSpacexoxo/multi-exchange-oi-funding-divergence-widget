import {
  analyze,
  fixtureMarket,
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
export * from './orders.js'
