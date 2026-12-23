import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const sdk = fileURLToPath(new URL('.', import.meta.url))
const out = resolve(sdk, 'dist')
const assets = resolve(sdk, '../client/public/sdk')
const notice = await readFile(resolve(sdk, 'THIRD_PARTY.txt'), 'utf8')
const manifest = JSON.parse(await readFile(resolve(sdk, 'package.json'), 'utf8'))
await mkdir(assets, { recursive: true })
await build({
  root: sdk,
  configFile: false,
  publicDir: false,
  build: {
    outDir: out, emptyOutDir: false,
    lib: {
      entry: resolve(sdk, 'src/index.ts'), name: 'GhostTrace', formats: ['es', 'iife'],
      fileName: format => format === 'es' ? 'index.js' : 'ghosttrace.js',
    },
    rolldownOptions: { output: { exports: 'named', banner: '/*!\n' + notice + '*/' } },
  },
})
await copyFile(resolve(out, 'ghosttrace.js'), resolve(assets, 'ghosttrace.js'))
execFileSync(process.execPath, [process.env.npm_execpath, 'pack', '--offline', '--ignore-scripts',
  '--pack-destination', assets, '--silent'], {cwd: sdk, stdio: 'inherit'})
console.log('Local downloads ready for ' + manifest.name + ' v' + manifest.version)
