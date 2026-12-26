import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import nock from 'nock'
import { snapshot } from '../dist/index.js'
import { markets } from './public.mjs'
nock.disableNetConnect()
afterEach(() => nock.cleanAll())
test('real public SDK transports normalize all ten venues into matching units', async () => {
  markets()
  const s = await snapshot('BTC/USDT')
  for (const r of s.rows) {
    assert.equal(r.market, 'perp', r.exchange)
    assert.equal(r.oiUsd, 100, r.exchange)
    assert.equal(r.volumeUsd, 200, r.exchange)
    assert.equal(r.rate8h, 0.0002, r.exchange)
    assert.equal(r.mark ?? r.last, 100, r.exchange)
    if (r.exchange !== 'coinbase') assert.equal(r.index, 99, r.exchange)
  }
})
test('keyless Coinbase spot fallback, no imaginary OI on failed venues', async () => {
  const api = nock('https://api.coinbase.com', { badheaders: ['authorization'] })
  api.get('/api/v3/brokerage/market/products').query(true).reply(200, { products: [] })
  api
    .get('/api/v3/brokerage/market/products/BTC-USD')
    .reply(200, { product_id: 'BTC-USD', price: '123', volume_24h: '10' })
  const s = await snapshot('BTC/USDT', { exchanges: ['coinbase', 'gateio'] })
  assert.equal(s.rows[0].market, 'spot')
  assert.equal(s.rows[0].last, 123)
  assert.equal(s.rows[1].market, 'unavailable')
  assert.equal(s.weightedRate8h, null)
  api.done()
})

test('all SDKs fall back to public spot tickers when perpetual endpoints fail', async () => {
  const get = (host, path, data, query = true) =>
    nock('https://' + host)
      .get(path)
      .query(query)
      .reply(200, data)
  get('api.gateio.ws', '/api/v4/spot/tickers', [{ last: '10', quote_volume: '100' }])
  get('api.kucoin.com', '/api/v1/market/stats', {
    code: '200000',
    data: { last: '10', volValue: '100' },
  })
  get('api.coinbase.com', '/api/v3/brokerage/market/products/BTC-USD', {
    product_id: 'BTC-USD',
    price: '10',
    volume_24h: '10',
  })
  nock('https://api.hyperliquid.xyz')
    .post('/info', { type: 'spotMetaAndAssetCtxs' })
    .reply(200, [
      { tokens: [{ name: 'USDC' }, { name: 'BTC' }], universe: [{ name: '@1', tokens: [1, 0] }] },
      [{ coin: '@1', markPx: '10', dayNtlVlm: '100' }],
    ])
  get('api.kraken.com', '/0/public/Ticker', {
    error: [],
    result: { BTCUSD: { c: ['10'], v: ['0', '10'], p: ['0', '10'] } },
  })
  get(
    'api-aws.huobi.pro',
    '/market/detail/merged',
    { status: 'ok', tick: { close: 10, vol: 100 } },
    { symbol: 'btcusdt' },
  )
  get('api.binance.com', '/api/v3/ticker/24hr', { lastPrice: '10', quoteVolume: '100' })
  get(
    'api.bybit.com',
    '/v5/market/tickers',
    { retCode: 0, result: { list: [{ lastPrice: '10', turnover24h: '100' }] } },
    { category: 'spot', symbol: 'BTCUSDT' },
  )
  get(
    'www.okx.com',
    '/api/v5/market/ticker',
    { code: '0', msg: '', data: [{ last: '10', volCcy24h: '100' }] },
    { instId: 'BTC-USDT' },
  )
  get('api.bitget.com', '/api/v2/spot/market/tickers', {
    code: '00000',
    data: [{ lastPr: '10', quoteVolume: '100' }],
  })
  const s = await snapshot('BTC/USDT')
  for (const r of s.rows) {
    assert.equal(r.market, 'spot', r.exchange)
    assert.equal(r.volumeUsd, 100, r.exchange)
    assert.equal(r.last, 10, r.exchange)
    assert.equal(r.sharePct, null, r.exchange)
  }
  assert.equal(s.weightedRate8h, null)
  assert.equal(s.totalOiUsd, 0)
})
