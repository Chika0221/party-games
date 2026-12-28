import { io } from "socket.io-client";

// 同一オリジン（localhost:3000など）に接続します。接続は各画面の useGameState が開始します
export const socket = io({
  path: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/socket.io`,
  autoConnect: false,
});
