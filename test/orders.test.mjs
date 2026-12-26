import { test, beforeEach, afterEach } from 'node:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, generateKeyPairSync } from 'node:crypto'
import assert from 'node:assert/strict'
import nock from 'nock'
import { markets } from './public.mjs'
import { exchanges, planOrder, cancelOwned } from '../dist/index.js'

nock.disableNetConnect()
const random = () => randomBytes(32).toString('base64')
const request = { symbol: 'BTC/USDT', side: 'sell', exchange: 'bybit', notionalUsd: 50, live: true }
let journal
beforeEach(async () => {
  process.env.HOME = await mkdtemp(join(tmpdir(), 'oi-test-'))
  journal = join(process.env.HOME, '.siebly-oi', 'orders.json')
  Object.assign(process.env, {
    OI_MAX_ORDER_USD: '75',
    OI_MAX_SESSION_USD: '200',
    OI_MAX_DAILY_USD: '300',
    OI_MAX_OPEN_ORDERS: '3',
  })
  for (const ex of exchanges) {
    const prefix = ex.toUpperCase()
    process.env[prefix + '_API_KEY'] = randomBytes(16).toString('hex')
    process.env[prefix + '_API_SECRET'] = random()
    process.env[prefix + '_API_PASSPHRASE'] = random()
  }
  process.env.COINBASE_API_SECRET = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  }).privateKey.export({ format: 'pem', type: 'sec1' })
  process.env.HYPERLIQUID_PRIVATE_KEY = '0x' + randomBytes(32).toString('hex')
  process.env.HYPERLIQUID_ACCOUNT_ADDRESS = '0x' + randomBytes(20).toString('hex')
  markets()
})
afterEach(async () => {
  nock.cleanAll()
  await rm(process.env.HOME, { recursive: true, force: true })
})
const id = '12345'
const cases = {
  gateio: [{ id: +id }, 'sign', 'x-gate-channel-id', 'gateapinode'],
  kucoin: [
    { code: '200000', data: { orderId: id } },
    'kc-api-sign',
    'kc-api-partner',
    'NODESDKFUTURES',
  ],
  coinbase: [
    { success: true, success_response: { order_id: id } },
    'authorization',
    'user-agent',
    /^cbnode\//,
  ],
  hyperliquid: [
    { status: 'ok', response: { type: 'order', data: { statuses: [{ resting: { oid: +id } }] } } },
  ],
  kraken: [{ result: 'success', sendStatus: { status: 'placed', order_id: id } }, 'authent'],
  htx: [{ status: 'ok', data: { order_id_str: id } }],
  binance: [{ orderId: +id }],
  bybit: [{ retCode: 0, result: { orderId: id } }, 'x-bapi-sign', 'x-referer', 'bybitapinode'],
  okx: [{ code: '0', msg: '', data: [{ sCode: '0', ordId: id }] }, 'ok-access-sign'],
  bitget: [{ code: '00000', data: { orderId: id } }, 'access-sign', 'x-channel-api-code', 'hbnni'],
}
for (const exchange of exchanges)
  test(exchange + ' signs with unchanged SDK attribution', async () => {
    const [response, signature, header, expected] = cases[exchange]
    const seen = []
    if (exchange === 'hyperliquid')
      nock('https://api.hyperliquid.xyz')
        .post('/info', (b) => b.type === 'maxBuilderFee')
        .reply(200, '100')
    const path = {
      gateio: 'api.gateio.ws/api/v4/futures/usdt/orders',
      kucoin: 'api-futures.kucoin.com/api/v1/orders',
      coinbase: 'api.coinbase.com/api/v3/brokerage/orders',
      hyperliquid: 'api.hyperliquid.xyz/exchange',
      kraken: 'futures.kraken.com/derivatives/api/v3/sendorder',
      htx: 'api.hbdm.com/linear-swap-api/v1/swap_order',
      binance: 'fapi.binance.com/fapi/v1/order',
      bybit: 'api.bybit.com/v5/order/create',
      okx: 'www.okx.com/api/v5/trade/order',
      bitget: 'api.bitget.com/api/v2/mix/order/place-order',
    }[exchange]
    const url = new URL('https://' + path)
    nock(url.origin)
      .persist()
      .post(url.pathname)
      .query(true)
      .reply(function (uri, body) {
        seen.push({ headers: this.req.headers, body, uri })
        return [200, response]
      })
    const result = await planOrder({ ...request, exchange })
    assert.equal(result.orderId, id)
    const { body, headers, uri } = seen.find(
      (r) => exchange !== 'hyperliquid' || r.body.action?.type === 'order',
    )
    if (signature) assert.ok(headers[signature])
    if (header)
      assert.match(
        headers[header],
        expected instanceof RegExp ? expected : new RegExp('^' + expected + '$'),
      )
    switch (exchange) {
      case 'kucoin':
        assert.ok(headers['kc-api-partner-sign'])
        break
      case 'coinbase':
        assert.match(body.client_order_id, /^cbnode/)
        break
      case 'hyperliquid':
        assert.ok(body.signature.r)
        assert.deepEqual(body.action.builder, {
          b: '0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2',
          f: 100,
        })
        assert.ok(
          seen.some(
            (r) =>
              r.body.action?.type === 'setReferrer' &&
              r.body.action.code === 'SIEBLY' &&
              r.body.signature,
          ),
        )
        break
      case 'kraken':
        assert.equal(new URLSearchParams(body).get('broker'), 'AA56 N84G TOOP ELJQ')
        break
      case 'htx':
        assert.ok(uri.includes('Signature='))
        assert.equal(body.channel_code, 'AA8568bd0c')
        break
      case 'binance': {
        const params = new URLSearchParams(uri.split('?')[1] || body)
        assert.ok(params.get('signature'))
        assert.match(params.get('newClientOrderId'), /^x-AmC1cKnh/)
        break
      }
      case 'okx':
        assert.equal(body.tag, '159881cb7207BCDE')
        break
    }
    const raw = await readFile(journal, 'utf8')
    assert.ok(!raw.includes(process.env[exchange.toUpperCase() + '_API_KEY']))
    assert.ok(!raw.includes(process.env[exchange.toUpperCase() + '_API_SECRET']))
  })
test('live requires explicit opt-in, keys and bounded caps', async () => {
  delete process.env.BYBIT_API_KEY
  assert.equal((await planOrder({ ...request, live: undefined })).dryRun, true)
  await assert.rejects(planOrder(request), /Missing BYBIT/)
  await assert.rejects(planOrder({ ...request, fixture: true }), /fixtures/)
  for (const notionalUsd of [-1, 0, NaN, Infinity, 76, 101])
    await assert.rejects(planOrder({ ...request, notionalUsd }), /cap/)
  delete process.env.OI_MAX_DAILY_USD
  await assert.rejects(planOrder(request), /Missing OI_MAX_DAILY/)
  process.env.OI_MAX_DAILY_USD = '501'
  await assert.rejects(planOrder(request), /Invalid daily/)
})
const bybit = () => nock('https://api.bybit.com')
test('ownership, account binding, dry cancellation and cumulative caps', async () => {
  bybit()
    .post('/v5/order/create', (b) => b.qty === '0.5' && b.timeInForce === 'PostOnly')
    .reply(200, cases.bybit[0])
  const submitted = await planOrder(request)
  await assert.rejects(cancelOwned('bybit', 'unknown', true), /owned/)
  await assert.rejects(cancelOwned('binance', id, true), /owned/)
  const key = process.env.BYBIT_API_KEY
  process.env.BYBIT_API_KEY = random()
  await assert.rejects(cancelOwned('bybit', id, true), /account/)
  process.env.BYBIT_API_KEY = key
  assert.equal((await cancelOwned('bybit', submitted.orderId)).dryRun, true)
  process.env.OI_MAX_OPEN_ORDERS = '1'
  await assert.rejects(planOrder(request), /Open order cap/)
  const mock = bybit()
    .post('/v5/order/cancel', (b) => b.orderId === id && b.symbol === 'BTCUSDT')
    .reply(200, cases.bybit[0])
  await cancelOwned('bybit', id, true)
  mock.done()
  await assert.rejects(cancelOwned('bybit', id, true), /owned/)
  process.env.OI_MAX_SESSION_USD = '99'
  await assert.rejects(planOrder(request), /Session cap/)
  process.env.OI_MAX_SESSION_USD = '150'
  process.env.OI_MAX_DAILY_USD = '99'
  await assert.rejects(planOrder(request), /Daily cap/)
})
test('ambiguous submissions reserve capacity and corrupt journals fail closed', async () => {
  process.env.OI_MAX_OPEN_ORDERS = '1'
  bybit().post('/v5/order/create').reply(500, {})
  await assert.rejects(planOrder(request), /not confirmed/)
  await assert.rejects(planOrder(request), /Open order cap/)
  await writeFile(journal, '[{}]')
  await assert.rejects(planOrder(request), /Invalid order journal/)
})
test('a concurrent process cannot place an order while another holds the journal', async () => {
  const { mkdir } = await import('node:fs/promises')
  const lock = join(process.env.HOME, '.siebly-oi', 'lock')
  await mkdir(lock, { recursive: true })
  await assert.rejects(planOrder(request), /locked/)
})
test('session window includes recent reservations from a previous CLI process', async () => {
  bybit().post('/v5/order/create').reply(200, cases.bybit[0])
  await planOrder(request)
  const records = JSON.parse(await readFile(journal, 'utf8'))
  records[0].session = 'previous'
  await writeFile(journal, JSON.stringify(records))
  process.env.OI_MAX_SESSION_USD = '60'
  await assert.rejects(planOrder(request), /Session cap/)
})
