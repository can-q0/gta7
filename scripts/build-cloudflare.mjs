import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { loadAndParseConfig } from '@cloudflare/config'
import {
  cleanBuildOutputDir,
  getWorkerBundleDir,
  writeAssets,
  writeRootConfig,
  writeWorkerConfig,
  readBuildOutput
} from '@cloudflare/build-output-utils'
import { bundleRooms } from './rooms-build.mjs'

const root = process.cwd()
const buildContext = { isPreview: false }
const { result } = await loadAndParseConfig(resolve(root, 'cloudflare.config.ts'), buildContext)
if (!result.success) throw result.error
await cleanBuildOutputDir(root)
const dir = getWorkerBundleDir(root)
await mkdir(dir, { recursive: true })
await writeFile(resolve(dir, 'worker.mjs'), await bundleRooms())
await writeRootConfig({ root, buildContext })
await writeWorkerConfig({
  root,
  config: result.data.worker,
  manifest: {
    type: 'complete',
    mainModule: 'worker.mjs',
    modules: { 'worker.mjs': { type: 'esm' } }
  }
})
await writeAssets({ root, sourceDirectory: resolve(root, 'dist') })
await readBuildOutput(root)
