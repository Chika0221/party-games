# party-kit

司会者・大画面・参加者で遊ぶゲームの共通部品です。ゲーム固有の決まりは入れません。使い方の全体は [template/docs/implementation.md](../../template/docs/implementation.md) にあります。

| 入口 | 中身 |
| --- | --- |
| `party-kit/server` | `startServer({ root, game, dataDir, handleRequest })`、`GameError(message, code)`、`attachRooms(io, game, { now, rooms, onChange })`、`serveBuilt({ dir, basePath })`、`ROOM_TTL_MS`、`EMPTY_ROOM_MS` |
| `party-kit/client` | `createPartyClient<Views>(name)` → `{ createRoom, useRoom, hostToken }`、`usePage`、`navigate`、`Link`、`withBase`、`playerUrl`、`Qr`、`CountPicker`、`createSound`、`SoundButton`、`useWaitingText`、`rememberedName`、`rememberName`、型 `Reply` / `RoomStatus` / `Notice` |
| `party-kit/shared` | `CODE_LENGTH`、`CODE_ALPHABET`、`normalizeCode` |

- 部屋コードとQRコードでの参加、司会者の合言葉、自動の復帰、部屋のファイル保存を受け持ちます
- 本番はビルド済みの画面（`dist`、ハブからなら `dist-hub`）を配ります。開発中だけ Vite を読み込み、同じポートで動かします
- ハブで動かすと、司会者が次に作った部屋へ、参加者と大画面が自動で移ります
- React と Vite は、使うゲームと同じ版にそろえます
- `client` は TypeScript のまま配り、ゲーム側の Vite が変換します
