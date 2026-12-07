import { roomsDevPlugin } from './scripts/rooms-local.mjs'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const notices = [
  'node_modules/three/LICENSE',
  'src/assets/Barlow-LICENSE.txt',
  'src/assets/BarlowCondensed-LICENSE.txt',
  'src/assets/surfaces/CREDITS.txt',
]
  .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'))
  .join('\n\n')

const buildClerkPubKey =
  process.env.CLERK_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
  process.env.VITE_CLERK_PUBLISHABLE_KEY ||
  ''

export default defineConfig({
  base: './',
  define: {
    __BUILD_CLERK_PUBLISHABLE_KEY__: JSON.stringify(buildClerkPubKey)
  },
  server: { proxy: { '/api': { target: 'http://127.0.0.1', ws: true } } },
  plugins: [
    roomsDevPlugin(),
    viteSingleFile(),
    {
      name: 'embedded-licenses',
      transformIndexHtml: (html) =>
        html.replace(
          '</body>',
          '<script type="text/plain" id="licenses">' + notices + '</script></body>'
        ),
    },
  ],
  build: { target: 'es2020', chunkSizeWarningLimit: 2400 },
})
