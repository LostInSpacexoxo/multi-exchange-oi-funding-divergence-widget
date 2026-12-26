import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, snapshot, csv, exchanges } from '../dist/index.js'

const row = (fundingRate, oiUsd = 100, intervalHours = 8) => ({
  exchange: 'gateio',
  market: 'perp',
  fundingRate,
  oiUsd,
  intervalHours,
})
const score = (...rows) => analyze(rows)
test('normalizes hourly funding and weights only paired observations', () => {
  const s = score(
    row(0.0001, 300, 1),
    row(0),
    row(null, 400),
    row(0.0004, 0),
    { ...row(1), market: 'spot' },
    { ...row(1), market: 'unavailable' },
  )
  assert.ok(Math.abs(s.weightedRate8h - 0.0006) < 1e-12)
  assert.ok(Math.abs(s.annualizedPct - 65.7) < 1e-9)
  assert.equal(s.totalOiUsd, 800)
  assert.equal(s.rows[1].sharePct, 12.5)
  assert.equal(s.medianRate8h, 0.0004)
  assert.equal(s.rows[0].spread8h, 0.0004)
  assert.ok(Math.abs(s.rows[0].zScore - Math.sqrt(1.5)) < 1e-9)
  assert.equal(s.rows[4].rate8h, null)
  assert.equal(s.regime, 'crowded-long')
})
test('handles missing data, zero deviation, negative and opposing rates', () => {
  assert.equal(score(row(null), row(NaN), row(0.1, 10, 0)).weightedRate8h, null)
  assert.equal(score(row(0)).rows[0].zScore, 0)
  assert.equal(score(row(0.00001)).regime, 'balanced')
  assert.equal(score(row(-0.0004)).regime, 'crowded-short')
  const s = score(row(-0.0004, 600), row(0.0002), row(0.0002))
  assert.equal(s.regime, 'divergent')
  assert.ok(s.rows[0].alerts.includes('opposite'))
  assert.ok(score(row(0.001)).rows[0].alerts.includes('extreme'))
})
test('CSV protects formula cells, preserves numeric negatives and quotes', () => {
  const s = score(row(-0.02))
  for (const prefix of ['=', '  +', '-', '@', '\t', '\r', '\n']) {
    s.rows[0].exchange = prefix + 'a,"x"'
    const out = csv(s)
    assert.ok(out.includes(`"'${prefix}a,""x"""`))
    assert.ok(out.includes(',-0.02,'))
  }
})
test('snapshots isolate failed venues, redact errors and validate inputs', async () => {
  const s = await snapshot('btc/usdt', {
    fetchMarket: async (ex) => {
      if (ex === 'htx') throw Error('private details')
      return { ...row(0), exchange: ex }
    },
  })
  assert.equal(s.symbol, 'BTC/USDT')
  assert.equal(s.rows.length, 10)
  assert.equal(s.rows.filter((r) => r.market === 'unavailable').length, 1)
  assert.ok(!JSON.stringify(s).includes('private'))
  assert.deepEqual(
    (await snapshot('BTC/USDT', { fixture: true })).rows.map((r) => r.exchange),
    exchanges,
  )
  for (const venues of [[], ['bad'], ['okx', 'okx']])
    await assert.rejects(snapshot('BTC/USDT', { exchanges: venues }))
  await assert.rejects(snapshot('BTC/EUR', { fixture: true }))
})
