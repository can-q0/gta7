import { build } from 'esbuild'

export async function bundleRooms() {
  const buildClerkPubKey =
    process.env.CLERK_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    process.env.VITE_CLERK_PUBLISHABLE_KEY ||
    ''
  const result = await build({
    entryPoints: ['server/worker.js'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    external: ['cloudflare:workers'],
    define: {
      __BUILD_CLERK_PUBLISHABLE_KEY__: JSON.stringify(buildClerkPubKey)
    },
    write: false,
    treeShaking: true
  })
  return result.outputFiles[0].text
}
