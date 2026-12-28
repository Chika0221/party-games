# party-kit

司会者・大画面・参加者で遊ぶゲームの共通部品です。ゲーム固有の決まりは入れません。使い方の全体は [template/docs/implementation.md](../../template/docs/implementation.md) にあります。

| 入口 | 中身 |
| --- | --- |
| `party-kit/server` | `startServer({ next, game })`、`attachRooms(io, game, { now })`、`GameError(message, code)`、`ROOM_TTL_MS` |
| `party-kit/client` | `createPartyClient<Views>(name)` → `{ createRoom, useRoom }`、`Qr`、`playerUrl`、`useOrigin`、型 `Reply` / `RoomStatus` |
| `party-kit/shared` | `CODE_LENGTH`、`CODE_ALPHABET`、`normalizeCode` |

- `next` はゲームから渡します。ここで読み込むと、ゲームとは別の版になることがあるためです
- React は、使うゲームと同じ版にそろえます
- `client` は TypeScript のまま配り、ゲーム側の Turbopack が変換します
- 部屋のファイル保存とタイマーはありません
