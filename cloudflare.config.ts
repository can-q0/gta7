import { bindings, defineConfig, exports } from 'cf/config'

const name = 'nightshift-after-hours'

export default defineConfig({
  worker: {
    name,
    compatibilityDate: '2026-11-27',
    entrypoint: './server/worker.js',
    workersDev: true,
    env: {
      ROOMS: bindings.durableObject({ worker: name, exportName: 'CityRoom' }),
      ASSETS: bindings.assets(),
    },
    exports: { CityRoom: exports.durableObject({ storage: 'sqlite' }) },
    assets: { runWorkerFirst: ['/api/*'] },
  },
})
