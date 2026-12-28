import { io, type ManagerOptions, type SocketOptions } from 'socket.io-client'

/** ハブで動いているときは、http://localhost:3000/oogiri-live のように /ゲーム名 まで渡せる */
export function connectTo(url: string, options: Partial<ManagerOptions & SocketOptions> = {}) {
  const { origin, pathname } = new URL(url)
  return io(origin, {
    path: `${pathname.replace(/\/+$/, '')}/socket.io`,
    transports: ['websocket'],
    forceNew: true,
    ...options,
  })
}
