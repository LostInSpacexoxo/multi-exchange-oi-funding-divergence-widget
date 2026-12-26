import { build } from 'esbuild'
import { chmod } from 'node:fs/promises'
for (const format of ['esm', 'iife']) {
  const globalName = format === 'iife' ? 'SieblyOiFundingWidget' : undefined
  await build({
    entryPoints: ['src/widget.ts'],
    format,
    globalName,
    outfile: globalName ? 'dist/widget.js' : 'dist/widget.mjs',
    platform: 'browser',
    bundle: true,
    target: 'es2020',
    minify: true,
  })
}
await chmod('dist/cli.js', 0o755)
