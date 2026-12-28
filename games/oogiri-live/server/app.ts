// ビルド済みの画面の配信と Socket.IO を、1つの HTTP サーバーにまとめる。

import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import sirv from 'sirv'
import { attachRealtime, type RealtimeOptions } from './realtime.ts'

export function createApp(options: { distDir: string } & RealtimeOptions) {
  const serveStatic = sirv(options.distDir, {
    single: true,
    // 起動時の一覧を使わず毎回ファイルを探すので、動かしたまま再ビルドしても新しい画面を開ける
    dev: true,
    etag: true,
    setHeaders(res, pathname) {
      // assets のファイル名には内容のハッシュが付くので、長く保存してよい
      const immutable = pathname.startsWith('/assets/')
      res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
    },
  })

  const basePath = options.basePath ?? ''
  const httpServer = createServer((req, res) => {
    // 画面のファイルは /ゲーム名 を外して探す
    if (basePath && req.url?.startsWith(basePath)) req.url = req.url.slice(basePath.length).replace(/^(?!\/)/, '/')
    const sendText = (status: number, body: string) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(body)
    }
    if (req.url?.split('?')[0] === '/healthz') return sendText(200, 'ok')
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(405, 'Method Not Allowed')
    serveStatic(req, res, () => {
      if (existsSync(join(options.distDir, 'index.html'))) return sendText(404, 'Not Found')
      sendText(503, '画面がビルドされていません。npm run build を実行してください')
    })
  })

  const realtime = attachRealtime(httpServer, options)
  return { httpServer, close: () => realtime.close() }
}
