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

export default defineConfig({
  base: './',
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
