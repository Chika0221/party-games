import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'

const port = Number(process.env.PORT ?? 3000)
// ハブから動かすときだけ、/ゲーム名 が入る
const basePath = process.env.BASE_PATH ?? ''
const distDir = fileURLToPath(new URL(basePath ? '../dist-hub' : '../dist', import.meta.url))
const app = createApp({ distDir, basePath })

app.httpServer.on('error', (error) => {
  console.error('サーバーを起動できませんでした', error)
  process.exit(1)
})
app.httpServer.listen(port, process.env.HOST ?? '0.0.0.0', () => {
  console.log(`http://localhost:${port} で待ち受けています`)
})

let stopping = false
async function shutdown() {
  if (stopping) return
  stopping = true
  // 閉じきれない接続が残っても、終了が長引かないようにする
  setTimeout(() => process.exit(0), 5000).unref()
  await app.close()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
