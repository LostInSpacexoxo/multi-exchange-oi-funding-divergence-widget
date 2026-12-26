import { RestClient as Gate } from 'gateio-api'
import { FuturesClient as Kucoin, SpotClient as KuSpot } from 'kucoin-api'
import { CBAdvancedTradeClient as Coinbase } from 'coinbase-api'
import { RestClient as Hyper } from '@siebly/hyperliquid-api'
import { DerivativesClient as Kraken, SpotClient as KrakenSpot } from '@siebly/kraken-api'
import { FuturesClient as Htx, SpotClient as HtxSpot } from '@siebly/htx-api'
import { USDMClient, MainClient } from 'binance'
import { RestClientV5 as Bybit } from 'bybit-api'
import { RestClient as Okx } from 'okx-api'
import { RestClientV2 as Bitget } from 'bitget-api'
import { normalize, type Exchange, type Market } from './engine.js'

export const network = { timeout: 8000, maxRedirects: 0 }
export function num(v: unknown) {
  if (typeof v !== 'number' && !(typeof v === 'string' && v.trim())) return null
  return Number.isFinite(Number(v)) ? Number(v) : null
}
function product(...values: unknown[]) {
  let result = 1
  for (const v of values) {
    const value = num(v)
    if (value === null) return null
    result *= value
  }
  return num(result)
}
const optional = <T>(call: Promise<T>) => call.catch(() => undefined)
const hours = (end: unknown, start: unknown) =>
  Number(end) > Number(start) && Number(start) > 0 ? (Number(end) - Number(start)) / 3600000 : 8

// All dollar quotes are mapped to the venue's liquid linear perpetual.
export async function perpetual(exchange: Exchange, base: string) {
  const symbol = base + 'USDT',
    pair = base + '-USDT',
    xbt = base === 'BTC' ? 'XBT' : base
  function quote(
    instrument: string,
    mark: unknown,
    index: unknown,
    volume: unknown,
    oi: unknown,
    rate: unknown,
    interval: unknown,
    last?: unknown,
  ): Market {
    const row: Market = {
      exchange,
      market: 'perp',
      instrument,
      mark: num(mark),
      index: num(index),
      last: num(last),
      volumeUsd: num(volume),
      oiUsd: num(oi),
      fundingRate: num(rate),
      intervalHours: num(interval) ?? 8,
    }
    if (!row.mark && !row.last && !row.index && row.fundingRate === null && row.oiUsd === null)
      throw Error('Empty perp')
    return row
  }
  switch (exchange) {
    case 'gateio': {
      const api = new Gate({}, network),
        contract = base + '_USDT'
      const params = { settle: 'usdt', contract } as const
      const [m, t] = await Promise.all([
        api.getFuturesContract(params),
        optional(api.getFuturesTickers(params)),
      ])
      return {
        row: quote(
          contract,
          m.mark_price,
          m.index_price,
          t?.[0]?.volume_24h_quote,
          product(m.position_size, m.quanto_multiplier, m.mark_price),
          m.funding_rate,
          Number(m.funding_interval) / 3600,
          m.last_price,
        ),
        multiplier: num(m.quanto_multiplier),
        step: 1,
        tick: num(m.order_price_round),
      }
    }
    case 'kucoin': {
      const id = xbt + 'USDTM'
      const { data: m } = await new Kucoin({}, network).getSymbol({ symbol: id })
      return {
        row: quote(
          id,
          m.markPrice,
          m.indexPrice,
          m.turnoverOf24h,
          product(m.openInterest, m.multiplier, m.markPrice),
          m.fundingFeeRate,
          (m.currentFundingRateGranularity || m.fundingRateGranularity) / 3600000,
          m.lastTradePrice,
        ),
        multiplier: num(m.multiplier),
        step: num(m.lotSize),
        tick: num(m.tickSize),
      }
    }
    case 'coinbase': {
      const api = new Coinbase({}, network)
      const list = await api.getPublicProducts({
        product_type: 'FUTURE',
        contract_expiry_type: 'PERPETUAL',
        get_all_products: true,
      })
      const p =
        list.products.find((p) => p.product_id === base + '-PERP-INTX') ??
        list.products.find(
          (p) =>
            p.future_product_details?.contract_expiry_type === 'PERPETUAL' &&
            (p.base_display_symbol === base ||
              p.future_product_details.contract_root_unit === base),
        )
      if (!p) throw Error('Missing product')
      const d = p.future_product_details,
        info = d?.perpetual_details
      const multiplier = num(d?.contract_size) ?? (p.product_id.endsWith('-PERP-INTX') ? 1 : null)
      return {
        row: quote(
          p.product_id,
          null,
          null,
          num(p.approximate_quote_24h_volume) ?? product(p.price, p.volume_24h, multiplier),
          product(info?.open_interest, multiplier, p.price),
          info?.funding_rate,
          1,
          p.price,
        ),
        multiplier,
        step: num(p.base_increment),
        tick: num(p.price_increment || p.quote_increment),
      }
    }
    case 'hyperliquid': {
      const [meta, contexts] = await new Hyper({}, network).getPerpAssetContexts()
      const asset = meta.universe.findIndex((a) => a.name === base && !a.isDelisted)
      const m = contexts[asset]!,
        digits = meta.universe[asset]!.szDecimals
      return {
        row: quote(
          base,
          m.markPx,
          m.oraclePx,
          m.dayNtlVlm,
          product(m.markPx, m.openInterest),
          m.funding,
          1,
        ),
        multiplier: 1,
        step: 10 ** -digits,
        tick: 10 ** Math.max(digits - 6, Math.min(0, Math.floor(Math.log10(+m.markPx)) - 4)),
        asset,
      }
    }
    case 'kraken': {
      const id = 'PF_' + xbt + 'USD'
      const { ticker: m } = await new Kraken({}, network).getTicker({ symbol: id })
      return {
        row: quote(
          id,
          m.markPrice,
          m.indexPrice,
          m.volumeQuote,
          product(m.openInterest, m.markPrice),
          num(m.relativeFundingRate) ??
            (num(m.fundingRate) !== null && m.indexPrice ? m.fundingRate! / m.indexPrice : null),
          1,
          m.last,
        ),
      }
    }
    case 'htx': {
      const api = new Htx({}, network),
        params = { contract_code: pair }
      const [funding, oi, mark, index, ticker, details] = await Promise.all([
        optional(api.getLinearSwapFundingRate(params)),
        optional(api.getLinearSwapOpenInterest(params)),
        optional(api.getLinearSwapMarkKlines({ ...params, period: '1min', size: 1 })),
        optional(api.getLinearSwapIndexPrice(params)),
        optional(api.getLinearSwapTicker(params)),
        optional(api.getLinearSwapContractInfo(params)),
      ])
      const f = funding?.data,
        o = oi?.data?.[0],
        px = mark?.data?.[0]?.close,
        contract = details?.data?.[0]
      return {
        row: quote(
          pair,
          px,
          index?.data?.[0]?.index_price,
          ticker?.tick?.trade_turnover ?? o?.trade_turnover,
          num(o?.value) ?? product(o?.amount, px ?? ticker?.tick?.close),
          f?.funding_rate,
          hours(f?.next_funding_time, f?.funding_time),
          ticker?.tick?.close,
        ),
        multiplier: num(contract?.contract_size),
        step: 1,
        tick: num(contract?.price_tick),
      }
    }
    case 'binance': {
      const api = new USDMClient({}, network)
      const [m, oi, ticker, info] = await Promise.all([
        api.getMarkPrice({ symbol }),
        optional(api.getOpenInterest({ symbol })),
        optional(api.get24hrChangeStatistics({ symbol })),
        optional(api.getFundingRates()),
      ])
      return {
        row: quote(
          symbol,
          m.markPrice,
          m.indexPrice,
          ticker?.quoteVolume,
          product(m.markPrice, oi?.openInterest),
          m.lastFundingRate,
          info?.find((v) => v.symbol === symbol)?.fundingIntervalHours,
          ticker?.lastPrice,
        ),
      }
    }
    case 'bybit': {
      const m = (await new Bybit({}, network).getTickers({ category: 'linear', symbol })).result
        .list[0]!
      return {
        row: quote(
          symbol,
          m.markPrice,
          m.indexPrice,
          m.turnover24h,
          num(m.openInterestValue) ?? product(m.openInterest, m.markPrice),
          m.fundingRate,
          m.fundingIntervalHour,
          m.lastPrice,
        ),
      }
    }
    case 'okx': {
      const api = new Okx({}, network),
        instId = pair + '-SWAP',
        p = { instId, instType: 'SWAP' } as const
      const [funds, ois, marks, indices, vol] = await Promise.all([
        optional(api.getFundingRate({ instId })),
        optional(api.getOpenInterest(p)),
        optional(api.getMarkPrice(p)),
        optional(api.getIndexTickers({ instId: pair })),
        optional(api.getTicker({ instId })),
      ])
      const f = funds?.[0],
        oi = ois?.[0],
        price = marks?.[0]?.markPx,
        t = vol?.[0]
      if (!f && !oi && !price && !t) throw Error('Missing swap')
      return {
        row: quote(
          instId,
          price,
          indices?.[0]?.idxPx,
          product(t?.volCcy24h, price ?? t?.last),
          num(oi?.oiUsd) ?? product(oi?.oiCcy, price),
          f?.fundingRate,
          hours(f?.nextFundingTime, f?.fundingTime),
          t?.last,
        ),
      }
    }
    case 'bitget': {
      const api = new Bitget({}, network),
        p = { symbol, productType: 'USDT-FUTURES' } as const
      const [ticker, contracts] = await Promise.all([
        api.getFuturesTicker(p),
        optional(api.getFuturesContractConfig(p)),
      ])
      const m = ticker.data[0]!,
        c = contracts?.data?.[0]
      return {
        row: quote(
          symbol,
          m.markPrice,
          m.indexPrice,
          m.usdtVolume ?? m.quoteVolume,
          product(m.holdingAmount, m.markPrice),
          m.fundingRate,
          c?.fundInterval,
          m.lastPr,
        ),
        multiplier: 1,
        step: num(c?.sizeMultiplier),
        tick: product(c?.priceEndStep, 10 ** -Number(c?.pricePlace)),
      }
    }
  }
}

async function spot(exchange: Exchange, base: string): Promise<Market> {
  const symbol = base + 'USDT',
    pair = base + '-USDT'
  function quote(instrument: string, price: unknown, volume: unknown): Market {
    const last = num(price)
    if (!last || last <= 0) throw Error('Missing spot')
    return { exchange, market: 'spot', instrument, last, volumeUsd: num(volume) }
  }
  switch (exchange) {
    case 'gateio': {
      const id = base + '_USDT',
        m = (await new Gate({}, network).getSpotTicker({ currency_pair: id }))[0]!
      return quote(id, m.last, m.quote_volume)
    }
    case 'kucoin': {
      const { data: m } = await new KuSpot({}, network).get24hrStats({ symbol: pair })
      return quote(pair, m.last, m.volValue)
    }
    case 'coinbase': {
      const m = await new Coinbase({}, network).getPublicProduct({ product_id: base + '-USD' })
      return quote(m.product_id, m.price, product(m.volume_24h, m.price))
    }
    case 'hyperliquid': {
      const [meta, ctx] = await new Hyper({}, network).getSpotAssetContexts()
      const id = meta.universe.find(
        (p) => meta.tokens[p.tokens[0]]?.name === base && meta.tokens[p.tokens[1]]?.name === 'USDC',
      )!.name
      const m = ctx.find((c) => c.coin === id)!
      return quote(id, m.markPx, m.dayNtlVlm)
    }
    case 'kraken': {
      const id = base + 'USD',
        m = Object.values((await new KrakenSpot({}, network).getTicker({ pair: id })).result)[0]!
      return quote(id, m.c[0], product(m.p[1], m.v[1]))
    }
    case 'htx': {
      const { tick } = await new HtxSpot({}, network).getTicker({ symbol: symbol.toLowerCase() })
      return quote(symbol, tick.close, tick.vol)
    }
    case 'binance': {
      const m = await new MainClient({}, network).get24hrChangeStatistics({ symbol })
      return quote(symbol, m.lastPrice, m.quoteVolume)
    }
    case 'bybit': {
      const m = (await new Bybit({}, network).getTickers({ category: 'spot', symbol })).result
        .list[0]!
      return quote(symbol, m.lastPrice, m.turnover24h)
    }
    case 'okx': {
      const m = (await new Okx({}, network).getTicker({ instId: pair }))[0]!
      return quote(pair, m.last, m.volCcy24h)
    }
    case 'bitget': {
      const m = (await new Bitget({}, network).getSpotTicker({ symbol })).data[0]!
      return quote(symbol, m.lastPr, m.quoteVolume)
    }
  }
}
export async function fetchMarket(exchange: Exchange, symbol: string): Promise<Market> {
  const base = normalize(symbol).split('/')[0]!
  try {
    return (await perpetual(exchange, base)).row
  } catch {
    try {
      return await spot(exchange, base)
    } catch {
      return { exchange, market: 'unavailable' }
    }
  }
}
