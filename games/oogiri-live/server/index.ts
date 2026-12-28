import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'
import { RoomStore } from './game/roomStore.ts'
import { createFileStore, dataDirOf } from './persistence.ts'

const port = Number(process.env.PORT ?? 3000)
// ハブから動かすときだけ、/ゲーム名 が入る
const basePath = process.env.BASE_PATH ?? ''
const distDir = fileURLToPath(new URL(basePath ? '../dist-hub' : '../dist', import.meta.url))
const files = createFileStore({ dir: dataDirOf(process.env, fileURLToPath(new URL('../data', import.meta.url))) })
const store = new RoomStore(undefined, await files.load())
const app = createApp({ distDir, basePath, store, onChange: files.save })

app.httpServer.on('error', (error) => {
  console.error('サーバーを起動できませんでした', error)
  process.exit(1)
})
app.httpServer.listen(port, process.env.HOST ?? '0.0.0.0', () => {
  console.log(`> このパソコン: http://localhost:${port}${basePath}`)
  for (const net of Object.values(networkInterfaces()).flat()) {
    if (net?.family === 'IPv4' && !net.internal) console.log(`> 同じ Wi-Fi から: http://${net.address}:${port}${basePath}`)
  }
})

let stopping = false
async function shutdown() {
  if (stopping) return
  stopping = true
  // 保存先が応答しないときや、閉じきれない接続が残ったときも、終了が長引かないようにする
  setTimeout(() => process.exit(0), 5000).unref()
  // 接続を閉じるのに手間取っても失わないよう、先に書き切る
  await files.flush()
  await app.close()
  await files.flush()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
