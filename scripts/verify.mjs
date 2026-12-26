import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const { name } = JSON.parse(await readFile('package.json', 'utf8'))
const cwd = await mkdtemp(join(tmpdir(), 'oi-package-'))
const run = (bin, args) => execFileSync(bin, args, { cwd, encoding: 'utf8', timeout: 120000 })
try {
  execFileSync('npm', ['pack', '--pack-destination', cwd, '--silent'], { stdio: 'inherit' })
  const [file] = await readdir(cwd)
  assert.ok(file.endsWith('.tgz'))
  const entries = run('tar', ['-tzf', file]).trim().split('\n')
  const allowed =
    /^package\/(?:package\.json|README\.md|LICENSE|demo\/index\.html|dist\/[a-z-]+\.(?:m?js|d\.ts))$/
  const sensitive =
    /\/workspace\b|\/home\/box\b|-----BEGIN [^\n]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|npm_)[\w-]{25,}|AKIA[A-Z0-9]{16}|(?:api[_-]?(?:secret|key)|private[_-]?key|password|token|passphrase)\s*["']?\s*[:=]\s*["'][^"'\n]+["']/i
  for (const entry of entries) {
    assert.ok(
      allowed.test(entry) && !/(?:test|spec|coverage|mock)/i.test(entry),
      'Unexpected package entry ' + entry,
    )
    const contents = run('tar', ['-xOzf', file, entry])
    assert.ok(!sensitive.test(contents), 'Potential local path or secret in ' + entry)
  }
  for (const entry of [
    'LICENSE',
    'dist/widget.js',
    'dist/widget.mjs',
    'dist/widget.d.ts',
    'dist/index.d.ts',
    'demo/index.html',
  ])
    assert.ok(entries.includes('package/' + entry), entry)
  console.log('Checked', entries.length, 'tarball entries')
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', './' + file])
  const modules = join(cwd, 'node_modules')
  assert.ok(run(join(modules, '.bin', name), ['--help']).includes('plan-order'))
  assert.ok(
    (await readFile(join(modules, name, 'dist/widget.js'), 'utf8')).includes(
      'SieblyOiFundingWidget',
    ),
  )
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `
 import {snapshot} from '${name}'
 import {mount} from '${name}/widget'
 if(typeof mount!=='function'||(await snapshot('BTC/USDT',{fixture:true})).rows.length!==10)throw Error()
 `,
  ])
  await writeFile(
    join(cwd, 'consumer.ts'),
    `
 import { snapshot, planOrder, type Snapshot } from '${name}'
 import { mount } from '${name}/widget'
 const data: Snapshot = await snapshot('BTC/USDT',{fixture:true})
 const plan=await planOrder({symbol:data.symbol,exchange:'okx',side:'buy',notionalUsd:50})
 if(!plan.dryRun){const id:string=plan.orderId}
 mount('#meter',{symbol:data.symbol,theme:'dark'}).destroy()
 `,
  )
  execFileSync(
    resolve('node_modules/.bin/tsc'),
    ['--strict', '--noEmit', '--module', 'NodeNext', '--target', 'ES2022', 'consumer.ts'],
    { cwd, stdio: 'inherit' },
  )
  console.log('Clean install, CLI, ESM, browser bundles and TypeScript declarations passed')
} finally {
  await rm(cwd, { recursive: true, force: true })
}
