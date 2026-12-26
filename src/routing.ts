import { RestClient as Gate } from 'gateio-api'
import { FuturesClient as Kucoin } from 'kucoin-api'
import { CBAdvancedTradeClient as Coinbase } from 'coinbase-api'
import { RestClient as Hyper } from '@siebly/hyperliquid-api'
import { DerivativesClient as Kraken } from '@siebly/kraken-api'
import { FuturesClient as Htx } from '@siebly/htx-api'
import { USDMClient } from 'binance'
import { RestClientV5 as Bybit } from 'bybit-api'
import { RestClient as Okx } from 'okx-api'
import { RestClientV2 as Bitget } from 'bitget-api'
import { network, num, perpetual } from './markets.js'
import type { Exchange } from './engine.js'

export async function instrumentRules(exchange: Exchange, base: string) {
  const data = await perpetual(exchange, base)
  const { instrument: symbol, mark, last } = data.row
  const price = mark ?? last
  if (!symbol || !price || price <= 0) throw Error()
  const common = { symbol, price, asset: data.asset }
  switch (exchange) {
    case 'kraken': {
      const meta = (await new Kraken({}, network).getInstruments()).instruments.find(
        (m) => m.symbol === symbol,
      )!
      return {
        ...common,
        multiplier: num(meta.contractSize),
        step: 10 ** -Number(meta.contractValueTradePrecision),
        tick: num(meta.tickSize),
      }
    }
    case 'binance': {
      const { symbols } = await new USDMClient({}, network).getExchangeInfo()
      const filters = symbols.find((m) => m.symbol === symbol)!.filters
      const size = filters.find((f) => f.filterType === 'LOT_SIZE')!,
        price = filters.find((f) => f.filterType === 'PRICE_FILTER')!
      return {
        ...common,
        multiplier: 1,
        step: num('stepSize' in size ? size.stepSize : null),
        tick: num('tickSize' in price ? price.tickSize : null),
      }
    }
    case 'bybit': {
      const m = (await new Bybit({}, network).getInstrumentsInfo({ category: 'linear', symbol }))
        .result.list[0]!
      return {
        ...common,
        multiplier: 1,
        step: num(m.lotSizeFilter.qtyStep),
        tick: num(m.priceFilter.tickSize),
      }
    }
    case 'okx': {
      const [m] = await new Okx({}, network).getInstruments({ instId: symbol, instType: 'SWAP' })
      if (!m || m.ctValCcy !== base) throw Error()
      return {
        ...common,
        multiplier: Number(m.ctVal) * Number(m.ctMult || 1),
        step: num(m.lotSz),
        tick: num(m.tickSz),
      }
    }
    default:
      return { ...common, multiplier: data.multiplier, step: data.step, tick: data.tick }
  }
}

export function required(name: string) {
  const value = process.env[name]?.trim()
  if (!value) throw Error('Missing ' + name)
  return value
}
export function credentials(exchange: Exchange) {
  const prefix = exchange.toUpperCase()
  if (exchange === 'hyperliquid')
    return {
      apiKey: required('HYPERLIQUID_ACCOUNT_ADDRESS'),
      apiSecret: required('HYPERLIQUID_PRIVATE_KEY'),
    }
  const apiKey = required(prefix + '_API_KEY'),
    apiSecret = required(prefix + '_API_SECRET').replaceAll('\\n', '\n')
  const apiPass = ['okx', 'kucoin', 'bitget'].includes(exchange)
    ? required(prefix + '_API_PASSPHRASE')
    : undefined
  return { apiKey, apiSecret, apiPass }
}

type Credentials = ReturnType<typeof credentials>
export interface Target {
  exchange: Exchange
  instrument: string
  asset?: number
}
export interface Template extends Target {
  side: 'sell' | 'buy'
  quantity: string
  price: string
}
const productType = 'USDT-FUTURES'
const upper = (side: Template['side']) => (side === 'buy' ? 'BUY' : 'SELL')

// Use SDK ID generators and defaults throughout. Never set partner fields here.
export async function submit(order: Template, auth: Credentials) {
  const { exchange, instrument: symbol, quantity: size, price, side, asset } = order
  const { apiKey, apiSecret, apiPass } = auth
  const keys = { apiKey, apiSecret }
  switch (exchange) {
    case 'gateio':
      return (
        await new Gate(keys, network).submitFuturesOrder({
          settle: 'usdt',
          contract: symbol,
          size: side === 'sell' ? -Number(size) : Number(size),
          price,
          tif: 'poc',
        })
      ).id
    case 'kucoin': {
      const api = new Kucoin({ ...keys, apiPassphrase: apiPass }, network)
      const res = await api.submitOrder({
        clientOid: api.generateNewOrderID(),
        symbol,
        side,
        type: 'limit',
        leverage: 1,
        size: Number(size),
        postOnly: true,
        price,
      })
      return res.data.orderId
    }
    case 'coinbase': {
      const api = new Coinbase(keys, network)
      const res = await api.submitOrder({
        product_id: symbol,
        client_order_id: api.generateNewOrderId(),
        side: upper(side),
        order_configuration: {
          limit_limit_gtc: { base_size: size, limit_price: price, post_only: true },
        },
      })
      return res.success ? res.success_response?.order_id : undefined
    }
    case 'hyperliquid': {
      const api = new Hyper({ privateKey: apiSecret, accountAddress: apiKey }, network)
      const res = await api.submitOrder({
        orders: [
          {
            a: asset!,
            b: side === 'buy',
            p: price,
            s: size,
            r: false,
            t: { limit: { tif: 'Alo' } },
          },
        ],
      })
      const status = res.status === 'ok' ? res.response.data.statuses[0] : undefined
      return status && 'resting' in status ? status.resting.oid : undefined
    }
    case 'kraken': {
      const { sendStatus } = await new Kraken(keys, network).submitOrder({
        symbol,
        side,
        size: Number(size),
        limitPrice: Number(price),
        orderType: 'post',
      })
      return sendStatus.status === 'placed' ? sendStatus.order_id : undefined
    }
    case 'htx': {
      const res = await new Htx(keys, network).submitLinearSwapIsolatedOrder({
        contract_code: symbol,
        direction: side,
        volume: Number(size),
        price,
        offset: 'open',
        lever_rate: 1,
        order_price_type: 'post_only',
      })
      return res.data.order_id_str
    }
    case 'binance': {
      const api = new USDMClient({ api_key: apiKey, api_secret: apiSecret }, network)
      return (
        await api.submitNewOrder({
          symbol,
          side: upper(side),
          quantity: Number(size),
          price: Number(price),
          type: 'LIMIT',
          timeInForce: 'GTX',
        })
      ).orderId
    }
    case 'bybit': {
      const res = await new Bybit({ key: apiKey, secret: apiSecret }, network).submitOrder({
        category: 'linear',
        symbol,
        side: side === 'buy' ? 'Buy' : 'Sell',
        orderType: 'Limit',
        price,
        qty: size,
        timeInForce: 'PostOnly',
      })
      return res.retCode === 0 ? res.result.orderId : undefined
    }
    case 'okx': {
      const [r] = await new Okx(auth, network).submitOrder({
        instId: symbol,
        side,
        sz: size,
        px: price,
        ordType: 'post_only',
        tdMode: 'isolated',
      })
      return r?.sCode === '0' ? r.ordId : undefined
    }
    case 'bitget': {
      const res = await new Bitget(auth, network).futuresSubmitOrder({
        symbol,
        side,
        productType,
        marginMode: 'isolated',
        marginCoin: 'USDT',
        orderType: 'limit',
        force: 'post_only',
        price,
        size,
      })
      return res.code === '00000' ? res.data.orderId : undefined
    }
  }
}

export async function cancel(
  { exchange, instrument: symbol, asset }: Target,
  orderId: string,
  auth: Credentials,
) {
  const { apiKey, apiSecret, apiPass } = auth
  const keys = { apiKey, apiSecret }
  switch (exchange) {
    case 'gateio': {
      const r = await new Gate(keys, network).cancelFuturesOrder({
        order_id: orderId,
        settle: 'usdt',
      })
      return String(r.id) === orderId && r.status === 'finished'
    }
    case 'kucoin':
      return (
        await new Kucoin({ ...keys, apiPassphrase: apiPass }, network).cancelOrderById({ orderId })
      ).data.cancelledOrderIds.includes(orderId)
    case 'coinbase':
      return (
        await new Coinbase(keys, network).cancelOrders({ order_ids: [orderId] })
      ).results.some((r) => r.success && r.order_id === orderId)
    case 'hyperliquid': {
      const r = await new Hyper(
        { privateKey: apiSecret, accountAddress: apiKey },
        network,
      ).cancelOrders({ cancels: [{ a: asset!, o: Number(orderId) }] })
      return r.status === 'ok' && r.response.data.statuses[0] === 'success'
    }
    case 'kraken':
      return (
        (await new Kraken(keys, network).cancelOrder({ order_id: orderId })).cancelStatus.status ===
        'cancelled'
      )
    case 'htx':
      return (
        (
          await new Htx(keys, network).cancelLinearSwapIsolatedOrder({
            contract_code: symbol,
            order_id: orderId,
          })
        ).data.successes === orderId
      )
    case 'binance':
      return (
        (
          await new USDMClient({ api_key: apiKey, api_secret: apiSecret }, network).cancelOrder({
            symbol,
            orderId,
          })
        ).status === 'CANCELED'
      )
    case 'bybit': {
      const r = await new Bybit({ key: apiKey, secret: apiSecret }, network).cancelOrder({
        category: 'linear',
        symbol,
        orderId,
      })
      return r.retCode === 0 && r.result.orderId === orderId
    }
    case 'okx': {
      const [r] = await new Okx(auth, network).cancelOrder({ instId: symbol, ordId: orderId })
      return r?.sCode === '0' && r.ordId === orderId
    }
    case 'bitget': {
      const r = await new Bitget(auth, network).futuresCancelOrder({
        symbol,
        orderId,
        productType,
        marginCoin: 'USDT',
      })
      return r.code === '00000' && r.data.orderId === orderId
    }
  }
}
