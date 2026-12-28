# 実装仕様

ゲームの決まりは [specification.md](specification.md) に書く。ここには作りと通信を書く。

## 1. 技術スタック

| 用途 | 使うもの |
| --- | --- |
| 実行環境 | Node.js 22 以上 |
| 画面 | Next.js 16（App Router、Turbopack）、React 19、TypeScript、Tailwind CSS 4 |
| 通信 | Socket.IO 4。Next.js と同じポートで動かす |
| 共通部品 | `party-kit`（このリポジトリの `packages/party-kit`） |
| テスト | Node.js 標準の `node --test` |

サーバー側のコードは Node.js が直接読むので、ビルドのいらない `.mjs` で書く。データベースは使わない。

## 2. フォルダ構成

```
server.mjs              起動。next と game を party-kit に渡すだけ
server/game.mjs         ゲームの決まり。通信のことは知らない
shared/constants.mjs    題名と上限。サーバーと画面の両方で使う
shared/types.ts         画面へ届く内容の型
app/page.tsx            入口。参加する／部屋を作る
app/admin/              司会者の画面
app/player/             参加者の画面
app/projector/          大画面
app/components/         部屋に入る前の案内など、複数の画面で使うもの
app/lib/party.ts        party-kit の通信に、このゲームの名前と型を付けたもの
app/lib/useSend.ts      操作の送信中とエラーの状態
test/                   ゲームの決まりのテスト
```

`next.config.ts` の `turbopack.root` は、リポジトリの根元を指す。フォルダを移すときは直す。

## 3. 画面の役割

| URL | 役割 | 入る条件 |
| --- | --- | --- |
| `/` | 参加する、部屋を作る | なし |
| `/admin?room=コード` | 司会者 | 部屋を作った端末に保存した合言葉 |
| `/player?room=コード` | 参加者 | 部屋コード |
| `/projector?room=コード` | 大画面 | 部屋コード。操作はできない |

部屋に入れないときは `RoomGate` が理由と次にできることを出す。通信が切れている間は `OfflineBar` を出し、操作のボタンを押せなくする。

## 4. ゲームの書き方

`server/game.mjs` は、次の形の `game` を書き出す。

```js
export const game = {
  createState: (options) => state,
  hostActions: { 名前(state, payload) {} },
  playerActions: { 名前(state, payload, deviceId) {} },
  views: {
    host: (state, connected) => ({}),    // connected は接続中の deviceId の Set
    projector: (state) => ({}),
    player: (state, deviceId) => ({}),
  },
};
```

- 操作は `state` を直接書き換える。断るときは、書き換える前に `GameError` を投げる。その文はそのまま画面に出る
- `payload` は形を確かめていない値として扱う
- 操作が成功すると、部屋の全員に、役割ごとの `views` の結果が届く
- `deviceId` は端末を表す公開用のID。ほかの人に見えてもなりすましには使えない。1台を何人かで使うゲームでは、参加者のIDを別に作る
- 時間で進む仕組み（タイマー）は party-kit にない

## 5. 部屋と再接続

- 部屋コードは4文字。見間違えやすい文字は使わない。入力は全角や小文字でもよい
- 部屋を作ると、司会者の合言葉（トークン）が1度だけ返り、その端末の localStorage に入る。別の端末では司会者になれない
- 参加者のトークンは `enter` で渡す。名前の登録より前なので、登録の返事だけが届かなくても、同じ端末なら続きから戻れる
- 切断しても参加者は残る。`useRoom` が、つながり直すたびに保存したトークンで入り直す
- localStorage のキーは `ゲーム名:役割:部屋コード`。ゲーム名は `app/lib/party.ts` で渡す
- 最後の操作から6時間たった部屋は消える。見ている端末には `room_gone` が届く
- 部屋はメモリだけにある。サーバーを止めると消え、複数台には分けられない

## 6. Socket イベント

画面から送るものは、すべて ack で返事を受ける。成功は `{ ok: true, ... }`、失敗は `{ ok: false, code, message }`。

| 向き | イベント | 内容 | 成功の返事 |
| --- | --- | --- | --- |
| 画面→サーバー | `create_room` | `createState` に渡す設定 | `{ room, token }` |
| 画面→サーバー | `enter` | `{ room, role, token? }`。`role` は `host` / `player` / `projector` | `{ view, token? }`。`token` は参加者だけ |
| 画面→サーバー | `action` | `{ type, payload }` | なし |
| サーバー→画面 | `state` | その役割の `views` の結果 | |
| サーバー→画面 | `room_gone` | なし | |

このゲームの操作:

| 役割 | `type` | `payload` | 使える場面 |
| --- | --- | --- | --- |
| 司会者 | `start` | `{ topic }` | `lobby`、`reveal` |
| 司会者 | `reveal` | なし | `answering` |
| 司会者 | `remove` | `{ playerId }` | いつでも |
| 参加者 | `join` | `{ name }` | いつでも |
| 参加者 | `answer` | `{ roundId, text }` | `answering` |

| `code` | 意味 |
| --- | --- |
| `room_not_found` | 部屋がない、または期限切れ |
| `not_host` | 司会者のトークンが合わない |
| `no_seat` | `enter` の前に操作した |
| `forbidden` | その役割にはない操作 |
| `bad_phase` | 場面が合わない（このゲームで決めた種類） |
| `bad_request` | 入力が正しくない |
| `busy` | 部屋が上限まである |
| `internal` | 想定外のエラー。詳しい内容はサーバーのログにだけ出す |
| `offline` | 返事がない。サーバーではなく画面側で付ける |

## 7. 秘密の情報

- 発表前の回答は `views` に入れない。画面で隠すだけでは、通信の中身から見えてしまう
- 本人にだけ見せる情報は `views.player` の `me` に入れる
- 司会者と参加者のトークンは、本人への返事にだけ入れる。party-kit はトークンをゲームに渡さないので、`views` から漏れることはない
- 司会者かどうかは、送られてきた値ではなく、`enter` でトークンを確かめた席で決める
- トークンや回答をログに出さない

## 8. 上限

| 項目 | 値 | 場所 |
| --- | --- | --- |
| 参加者 | 60人 | `shared/constants.mjs` |
| ニックネーム／お題／回答 | 12／60／40文字 | `shared/constants.mjs` |
| 部屋の数 | 1000 | party-kit |
| 部屋の期限 | 最後の操作から6時間 | party-kit |
| 1回に送れる大きさ | 16KB | party-kit |
| 返事を待つ時間 | 6秒 | party-kit |

## 9. 素材

音声・画像・フォントは、再配布できると確認した素材だけを入れる。リポジトリに入れること自体が再配布になるため、「無料で使える」だけでは足りない。
同じフォルダに `CREDITS.md` を置き、ファイル名、作者、入手元、ライセンス、改変の内容、確かめた日を書く。ひな形には素材を入れていない。

## 10. テスト

`npm test` で `test/**/*.test.mjs` を動かす。サーバーを立てずに `game` を直接呼ぶ。次は必ず書く。

- 始めから終わりまでの流れ
- 発表前の情報が、ほかの役割に届かないこと
- 場面に合わない操作と、おかしな入力を断ること

部屋、認証、再接続は party-kit のテストで確かめている。

## 11. 起動と配布

| 環境変数 | 意味 |
| --- | --- |
| `PORT` | ポート。初めは 3000 |
| `SSL_KEY_FILE`、`SSL_CERT_FILE` | 両方あれば https で起動する |
| `NODE_ENV` | `npm start` が `production` にする |
| `BASE_PATH`、`HOST` | ハブが入れる。手では使わない |

- スマホから開くときは `npm run build` と `npm start` を使う。`npm run dev` は、Next.js が `localhost` 以外からの開発用の通信を止める
- 画面のスリープ防止や傾きセンサーは、https でないと使えない。会場で使うなら、証明書を作って環境変数で渡す。証明書と鍵はコミットしない
- 外部のサービスに置くときは、WebSocket が使えて、1台で動き続けるものを選ぶ。静的な配信や、リクエストごとに起動する環境では動かない
- `SIGTERM` か `SIGINT` で接続を閉じて終わる

## 12. ハブで動かす

リポジトリのハブ（`hub/`）は、全ゲームを1つのアドレスにまとめ、このゲームを `/<フォルダ名>` で動かす。一覧に出す内容と起動するファイルは、`package.json` の `hub` に書く。`hub` を消すと一覧に載らない。

| 項目 | 内容 |
| --- | --- |
| `title`、`description`、`people` | 題名、短い説明、人数の目安 |
| `note` | 始める前に知っておくこと。なくてもよい |
| `server` | 起動するファイル |
| `links` | 一覧のボタン。`{ label, path }` で、先頭が主なボタンになる |

- ハブ用のビルドでは `BASE_PATH` に `/<フォルダ名>` が入り、結果は `.next-hub` に分かれる。単独のときは空で、`.next` に入る
- `next/link` と `next/navigation` には、Next.js が自動で付ける。`<a href>`、`fetch`、`new Audio`、`public/` のファイルには、画面側なら `process.env.NEXT_PUBLIC_BASE_PATH`、サーバー側なら `process.env.BASE_PATH` を自分で付ける。Socket.IO と `playerUrl` は party-kit が付ける
- ハブは一度に1作だけ動かす。ほかのゲームに替わるか終了すると、`SIGTERM` で止まり、部屋は消える
- 止まった後は、開いたままの画面が再接続を試みても動き出さない。画面を読み込み直すと、案内のページになる
