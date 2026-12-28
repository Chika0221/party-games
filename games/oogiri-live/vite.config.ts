import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const serverUrl = `http://127.0.0.1:${process.env.PORT ?? 3000}`

// ハブから動かすときだけ、/ゲーム名 が入る。ビルドの結果は単独用と分ける
const basePath = process.env.BASE_PATH ?? ''

export default defineConfig({
  base: `${basePath}/`,
  root: 'client',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./client/src', import.meta.url)) } },
  build: { outDir: basePath ? '../dist-hub' : '../dist', emptyOutDir: true },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: { '/socket.io': { target: serverUrl, ws: true } },
  },
})
