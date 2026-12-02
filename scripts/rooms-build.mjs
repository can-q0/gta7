import { build } from 'esbuild'

export async function bundleRooms() {
  const result = await build({
    entryPoints: ['server/worker.js'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    external: ['cloudflare:workers'],
    write: false,
    treeShaking: true
  })
  return result.outputFiles[0].text
}
