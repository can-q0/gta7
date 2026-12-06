import { loadAndParseConfig } from '@cloudflare/config'
import { resolve } from 'node:path'
import { Miniflare } from 'miniflare'
import { bundleRooms } from './rooms-build.mjs'

export async function localRooms(persist = false, extraEnv = {}) {
  const { result } = await loadAndParseConfig(resolve('cloudflare.config.ts'), { isPreview: false })
  if (!result.success) throw result.error
  const { name, compatibilityDate, exports, env } = result.data.worker
  const script = await bundleRooms()
  const extraBindings = Object.fromEntries(
    Object.entries(extraEnv || {}).map(([k, v]) => [k, { type: 'text', value: String(v) }])
  )
  const options = {
    host: '127.0.0.1',
    port: 0,
    cf: false,
    enableDevRegistry: false,
    ...(persist ? { resourcePersistencePath: resolve(persist) } : {}),
    workers: [
      {
        config: {
          name,
          compatibilityDate,
          exports,
          env: {
            ROOMS: env.ROOMS,
            ARENAS: env.ARENAS,
            ARENA_DIRECTORY: env.ARENA_DIRECTORY,
            HUB: env.HUB,
            ...extraBindings
          },
          manifest: {
            mainModule: 'worker.mjs',
            modules: { 'worker.mjs': { type: 'esm', contents: script } }
          }
        }
      }
    ]
  }
  const worker = new Miniflare(options)
  await worker.ready
  return worker
}

export function roomsDevPlugin() {
  return {
    name: 'local-multiplayer-rooms',
    apply: 'serve',
    async configureServer(server) {
      const worker = await localRooms('.cloudflare/state')
      server.config.server.proxy['/api'].target = (await worker.ready).origin
      server.httpServer?.once('close', () => worker.dispose())
    }
  }
}
