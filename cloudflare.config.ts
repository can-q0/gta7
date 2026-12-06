import { bindings, defineConfig, exports } from 'cf/config'

const name = 'nightshift-after-hours'

export default defineConfig({
  worker: {
    name,
    compatibilityDate: '2026-11-27',
    entrypoint: './server/worker.js',
    workersDev: true,
    previewUrls: false,
    env: {
      ROOMS: bindings.durableObject({ worker: name, exportName: 'CityRoom' }),
      ARENAS: bindings.durableObject({ worker: name, exportName: 'ArenaRoom' }),
      ARENA_DIRECTORY: bindings.durableObject({ worker: name, exportName: 'ArenaDirectory' }),
      HUB: bindings.durableObject({ worker: name, exportName: 'MatchHub' }),
      ASSETS: bindings.assets()
    },
    exports: {
      CityRoom: exports.durableObject({ storage: 'sqlite' }),
      ArenaRoom: exports.durableObject({ storage: 'sqlite' }),
      ArenaDirectory: exports.durableObject({ storage: 'sqlite' }),
      MatchHub: exports.durableObject({ storage: 'sqlite' })
    },
    assets: { runWorkerFirst: ['/api/*', '/admin', '/admin/*'] }
  }
})
