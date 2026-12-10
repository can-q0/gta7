import { build } from 'esbuild'

export async function bundleRooms() {
  const buildClerkPubKey =
    process.env.CLERK_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    process.env.VITE_CLERK_PUBLISHABLE_KEY ||
    ''
  const buildPolarAccessToken =
    process.env.POLAR_ACCESS_TOKEN ||
    process.env.POLAR_ORGANIZATION_ACCESS_TOKEN ||
    process.env.POLAR_API_KEY ||
    ''
  const buildPolarProductId =
    process.env.POLAR_PRODUCT_ID || process.env.NEXT_PUBLIC_POLAR_PRODUCT_ID || ''
  const buildPolarWebhookSecret = process.env.POLAR_WEBHOOK_SECRET || ''
  const buildPolarEnv = process.env.POLAR_ENV || ''
  const buildPolarSandbox = process.env.POLAR_SANDBOX || ''
  const result = await build({
    entryPoints: ['server/worker.js'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    external: ['cloudflare:workers'],
    define: {
      __BUILD_CLERK_PUBLISHABLE_KEY__: JSON.stringify(buildClerkPubKey),
      __BUILD_POLAR_ACCESS_TOKEN__: JSON.stringify(buildPolarAccessToken),
      __BUILD_POLAR_PRODUCT_ID__: JSON.stringify(buildPolarProductId),
      __BUILD_POLAR_WEBHOOK_SECRET__: JSON.stringify(buildPolarWebhookSecret),
      __BUILD_POLAR_ENV__: JSON.stringify(buildPolarEnv),
      __BUILD_POLAR_SANDBOX__: JSON.stringify(buildPolarSandbox)
    },
    write: false,
    treeShaking: true
  })
  return result.outputFiles[0].text
}
