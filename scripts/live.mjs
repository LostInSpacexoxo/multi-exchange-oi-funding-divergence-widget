if (process.env.RUN_LIVE_TESTS !== '1') {
  console.error('Refusing live requests. Set RUN_LIVE_TESTS=1 to enable public market checks.')
  process.exit(1)
}
const { snapshot } = await import('../dist/index.js')
const { rows } = await snapshot('BTC/USDT')
for (const row of rows) {
  const ok =
    !!(row.mark || row.last || row.index) &&
    (row.market === 'spot' || (row.rate8h !== null && row.oiUsd !== null))
  console.log(
    ok ? 'PASS' : 'FAIL',
    row.exchange,
    row.market,
    row.instrument ?? '-',
    'OI USD',
    row.oiUsd ?? '-',
    'funding/8h',
    row.rate8h ?? '-',
  )
  if (!ok) process.exitCode = 1
}
