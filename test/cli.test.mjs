import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
function cli(...args) {
  return spawnSync(process.execPath, ['dist/cli.js', ...args], { encoding: 'utf8', env: {} })
}
test('CLI snapshot filters, crowding table and CSV', () => {
  const s = cli('snapshot', '--exchanges', 'gateio,okx', '--fixture', '--json')
  assert.equal(s.status, 0)
  assert.equal(JSON.parse(s.stdout).rows.length, 2)
  assert.match(
    cli('crowding', '--symbols', 'BTC/USDT,SOL/USDT', '--fixture', '--table').stdout,
    /SOL\/USDT\s+divergent/,
  )
  assert.match(cli('snapshot', '--fixture', '--csv').stdout, /^symbol,exchange,market/)
  assert.equal(cli('snapshot', '--fixture', '--csv', '--json').status, 1)
})
test('CLI defaults to dry runs and refuses live fixtures, missing caps and malformed requests', () => {
  const args = [
    'plan-order',
    '--symbol',
    'BTC/USDT',
    '--exchange',
    'hyperliquid',
    '--notional-usd',
    '50',
    '--side',
    'sell',
  ]
  assert.equal(JSON.parse(cli(...args, '--fixture').stdout).dryRun, true)
  const live = cli(...args, '--live', '--fixture')
  assert.equal(live.status, 1)
  assert.match(live.stderr, /SIEBLY referral.*0.1% builder/)
  assert.match(cli(...args, '--live').stderr, /Missing OI_MAX/)
  assert.equal(cli('plan-order', '--live').status, 1)
})
