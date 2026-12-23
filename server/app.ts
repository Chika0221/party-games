// ビルド済みの画面の配信と Socket.IO を、1つの HTTP サーバーにまとめる。

import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import sirv from 'sirv'
import type { RoomStore } from './game/roomStore.ts'
import { attachRealtime } from './realtime.ts'

export function createApp(options: { distDir: string; store?: RoomStore }) {
  const serveStatic = existsSync(options.distDir)
    ? sirv(options.distDir, {
        single: true,
        setHeaders(res, pathname) {
          // assets のファイル名には内容のハッシュが付くので、長く保存してよい
          const immutable = pathname.startsWith('/assets/')
          res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
        },
      })
    : null

  const httpServer = createServer((req, res) => {
    const sendText = (status: number, body: string) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(body)
    }
    if (req.url?.split('?')[0] === '/healthz') return sendText(200, 'ok')
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(405, 'Method Not Allowed')
    if (!serveStatic) return sendText(503, '画面がビルドされていません。npm run build を実行してください')
    serveStatic(req, res, () => sendText(404, 'Not Found'))
  })

  const realtime = attachRealtime(httpServer, options.store)
  return { httpServer, close: () => realtime.close() }
}
