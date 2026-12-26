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
