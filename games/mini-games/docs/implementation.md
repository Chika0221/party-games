# 実装仕様

ゲームの決まりは [specification.md](specification.md) に書く。ここには作りと通信を書く。

## 1. 技術スタック

| 用途 | 使うもの |
| --- | --- |
| 実行環境 | Node.js 22 以上 |
| 画面 | React 19、Vite、TypeScript、Tailwind CSS 4 |
| 通信 | Socket.IO 4。画面と同じポートで動かす |
| 共通部品 | `party-kit`（このリポジトリの `packages/party-kit`） |
| テスト | Node.js 標準の `node --test` |

サーバー側のコードは Node.js が直接読むので、ビルドのいらない `.mjs` で書く。データベースは使わない。

## 2. フォルダ構成

```
server.mjs              起動。ゲームの決まりと保存先を party-kit に渡すだけ
server/game.mjs         進行、得点の合計、画面へ送る内容。通信のことは知らない
server/score.mjs        順位と得点
server/events/          種目ごとの決まり。1種目1ファイル。一覧は index.mjs
shared/constants.mjs    題名と上限。サーバーと画面の両方で使う
shared/types.ts         画面へ届く内容の型
index.html              画面の入れ物。題名と説明は constants.mjs から入る
app/main.tsx            画面の起動
app/App.tsx             URL と画面の対応
app/Home.tsx            入口。参加する／部屋を作る
app/admin/              司会者の画面
app/player/             参加者の画面
app/play/PlayArea.tsx   競技中のスマホの外枠。途中経過の保存と、記録の送信
app/events/             種目ごとの画面。1種目1ファイル。一覧は index.ts
app/projector/          大画面
app/components/         部屋に入る前の案内など、複数の画面で使うもの
app/lib/party.ts        party-kit の通信に、このゲームの名前と型を付けたもの
app/lib/useSend.ts      操作の送信中とエラーの状態
app/lib/clock.ts        測定用の時刻と残り時間
app/lib/progress.ts     競技の途中経過を端末に残す
public/                 そのまま配る素材。必要になったら作る
test/                   ゲームの決まりのテスト
data/                   部屋の保存先。コミットしない
```

画面の移動には、party-kit の `navigate("/admin?room=…")` と `<Link href>` を使う。`/ゲーム名` は自動で付き、読み込み直しは起きない。今の画面は `usePage()` で分かる。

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

加えて、次のものを必要なときだけ書ける。

| 名前 | 使いみち |
| --- | --- |
| `projectorActions: { 名前(state, payload, connectionId, context) {} }` | 大画面からの操作。大画面は部屋コードだけで開けるので、進行は任せない |
| `timers: { 名前: { at(state, info), run(state, context) } }` | 時間で進む仕組み。`at` が返した時刻（ミリ秒）に `run` を呼ぶ。`null` なら動かない |
| `onConnectionChange(state, { role, id, connected }, context)` | 参加者か大画面がつながった・切れたとき。`id` は `deviceId` か `connectionId` |
| `onClose(state, info)` | 部屋が消えたときの片付け。サーバーの終了では呼ばない |
| `maxRooms` | 同時に作れる部屋の数。省くと1000 |
| `saveState(state)`、`restoreState(saved)` | ファイルに残す形を変える（5章） |

- `info` は `{ code, now(), connected, projectors }`。`connected` は接続中の `deviceId`、`projectors` は接続中の `connectionId` の Set。`views` にも最後の引数で届く。大画面の `views` は `projector(state, connectionId, info)`
- `context` は `info` に `notify(type, payload)` を足したもの。`hostActions` と `playerActions` にも最後の引数で届く。`notify` は、正解の演出のように状態に残さない合図を部屋の全員へ送る。全員に届くので、秘密の情報を入れない。画面では `useRoom(役割, コード, { onNotice })` で受ける
- 時刻は `Date.now()` ではなく `info.now()` で調べ、次に進む時刻を `state` に持つ。`at` は状態が変わるたびに調べ直すので、止めるときは `null` を返すだけでよい。`run` の中では、時刻を次へ進めるか `null` にする。同じ時刻のままだと、もう呼ばれない
- `connectionId` は、つながり直すたびに変わる。`state` に入れるなら、`onConnectionChange` で切断したものを消し、`restoreState` でも消す
- 操作は `state` を直接書き換える。断るときは、書き換える前に `GameError` を投げる。その文はそのまま画面に出る
- `payload` は形を確かめていない値として扱う
- 操作が成功すると、部屋の全員に、役割ごとの `views` の結果が届く
- `deviceId` は端末を表す公開用のID。ほかの人に見えてもなりすましには使えない。1台を何人かで使うゲームでは、参加者のIDを別に作る

### 種目を足す

1. `shared/types.ts` の `EventId`、`Problems`、`Records` に足す
2. `server/events/<名前>.mjs` を作り、`index.mjs` に足す。形は `index.mjs` の `Event` に書いてある
   - `parse` は端末から届いた記録を疑い、ありえなければ `null` を返す。`elapsedMs`（競技が始まってからの時間）とも比べる
   - `key` が同じ人は同着になる。`text` で見えている記録が同じなら `key` も同じになるように、先に丸める
3. `app/events/<名前>.tsx` を作り、`index.ts` に足す。形は `types.ts` の `EventScreen` に書いてある
   - 時間は `now()` と `timeOf(event)` で測り、操作は `onPointerDown` で受ける
   - 途中経過は `save` で残し、読み込み直したら `saved` から続ける。終わったら `finish` を呼ぶ
   - 時間切れは `useTimeUp(endAt, …)` で受け、必ず `finish` を呼ぶ
4. `test/game.test.mjs` の、正しい記録とありえない記録の表に足す。足し忘れるとテストが落ちる

### 競技中の通信

- 競技の間、1人が送るのは `submit` の1回だけ。途中経過は送らない
- 送れなかったときは `PlayArea` が1秒おきに送り直す。送る前に読み込み直しても、端末に残した記録を送る
- 途中経過は localStorage の `mini-games:play:部屋コード` に1つだけ残す。次の競技で上書きする
- 残り時間は、サーバーの時刻ではなく `leftMs` で送る。画面は、受け取った時点から数える

## 5. 部屋と再接続

- 部屋コードは4文字。見間違えやすい文字は使わない。入力は全角や小文字でもよい
- 部屋を作ると、司会者の合言葉（トークン）が1度だけ返り、その端末の localStorage に入る。別の端末では司会者になれない
- 参加者のトークンは `enter` で渡す。名前の登録より前なので、登録の返事だけが届かなくても、同じ端末なら続きから戻れる
- 切断しても参加者は残る。`useRoom` が、つながり直すたびに保存したトークンで入り直す
- localStorage のキーは `ゲーム名:役割:部屋コード`。ゲーム名は `app/lib/party.ts` で渡す
- 例外は、全ゲームで同じ値を使う `party-games:party`（司会者の印）と `party-games:name`（参加者の名前）。ハブで次のゲームへ移るときに使う
- 最後の操作から6時間たった部屋は消える。見ている端末には `room_gone` が届く
- 司会者は `useRoom` の `closeRoom()` で部屋を閉じられる。見ている端末には `room_gone` が届く
- `maxRooms` を決めたゲームで上限のときは、誰もつながっていない状態が10分続いた部屋を片付けて場所を空ける。なければ `busy` で断る
- 部屋はサーバーのメモリに持ち、変わるたびに `data/rooms.json` へ保存する。サーバーを起動し直すと、同じ端末なら続きから戻れる。複数台には分けられない

保存の決まり:

- 約0.2秒ごとにまとめて書き、正常に終わるときは最後まで書き切る。強制終了や停電では、直前の操作が失われることがある
- ファイルには締め切り前の記録とトークンが入る。サーバーの実行ユーザーだけが読める権限で書き、中身をログに出さない
- `state` に入れられるのは、普通のオブジェクト、配列、`Map`、`Set`、文字列、数、真偽値、`null`、`undefined`。クラスや関数を持つなら、`saveState` で普通の値に直し、`restoreState` で戻す
- 残したくない項目は `saveState` で外す。`saveState` は、渡された `state` を書き換えずに新しい値を返す
- `state` の形を変えたら、前の版のファイルを読むことがある。`restoreState` で直すか、読めなければ例外を投げる
- 読めないファイルは `rooms.broken-*.json` として残し、空の状態で始める。書き込めなくても、ゲームは止めない

## 6. Socket イベント

画面から送るものは、すべて ack で返事を受ける。成功は `{ ok: true, ... }`、失敗は `{ ok: false, code, message }`。

| 向き | イベント | 内容 | 成功の返事 |
| --- | --- | --- | --- |
| 画面→サーバー | `create_room` | `createState` に渡す設定 | `{ room, token }` |
| 画面→サーバー | `enter` | `{ room, role, token? }`。`role` は `host` / `player` / `projector` | `{ view, token? }`。`token` は参加者だけ |
| 画面→サーバー | `action` | `{ type, payload }` | なし |
| 画面→サーバー | `close_room` | `{}`。司会者だけ | なし |
| 画面→サーバー | `move_room` | `{ room, token }`。作り直す前の部屋のコードと、司会者のトークン | なし |
| サーバー→画面 | `state` | その役割の `views` の結果 | |
| サーバー→画面 | `notice` | `{ type, payload }`。`notify` で送った合図 | |
| サーバー→画面 | `room_gone` | なし | |
| サーバー→画面 | `room_moved` | なし。司会者が同じゲームで部屋を作り直した | |

このゲームの操作:

| 役割 | `type` | `payload` | 使える場面 |
| --- | --- | --- | --- |
| 司会者 | `start` | `{ events }`。種目の印の並び | `lobby` |
| 司会者 | `shade` | `{ on }`。濃さ合わせにするか | `lobby`、`intro`、`standings` |
| 司会者 | `go`、`skip` | なし。始める、飛ばす | `intro` |
| 司会者 | `close` | なし | `play` |
| 司会者 | `standings`、`redo` | なし。総合順位へ、やり直す | `result` |
| 司会者 | `next` | なし | `standings` |
| 司会者 | `final` | なし | 最後の種目の `result` |
| 司会者 | `reset` | なし。最初に戻る、もう一度遊ぶ | `lobby` 以外 |
| 司会者 | `remove` | `{ playerId }` | いつでも |
| 参加者 | `join` | `{ name }` | いつでも |
| 参加者 | `ready` | なし | `intro` |
| 参加者 | `submit` | `{ roundId, record }`。`record` の形は `shared/types.ts` の `Records`。記録がなければ `null` | `play` |

このゲームのタイマー:

| 名前 | 動く時刻 | すること |
| --- | --- | --- |
| `go` | カウントの終わり | 競技を始め、問題を送る |
| `close` | 種目の時間の上限 + 2.5秒 | 自動で締め切る |
| `open` | 最終結果に進んで5秒後 | スマホにも最終順位を送る |

| `code` | 意味 |
| --- | --- |
| `room_not_found` | 部屋がない、または期限切れ |
| `not_host` | 司会者のトークンが合わない |
| `no_seat` | `enter` の前に操作した |
| `forbidden` | その役割にはない操作 |
| `bad_phase` | 場面が合わない（このゲームで決めた種類） |
| `already_sent`、`bad_record` | 記録が届いている、記録がありえない（このゲームで決めた種類） |
| `bad_request` | 入力が正しくない |
| `busy` | 部屋が上限まである |
| `internal` | 想定外のエラー。詳しい内容はサーバーのログにだけ出す |
| `offline` | 返事がない。サーバーではなく画面側で付ける |

## 7. 秘密の情報

- 種目の問題は、`play` になってから、その競技に出ていてまだ記録を送っていない人の `views.player` にだけ入れる
- 締め切る前の記録は、本人の `views.player` にだけ入れる。司会者と大画面には人数だけを送る
- 最終順位は、大画面が1位を出し終える（`opened`）まで `views.player` に入れない
- 本人にだけ見せる情報は `views.player` の `me` に入れる
- 司会者と参加者のトークンは、本人への返事にだけ入れる。party-kit はトークンをゲームに渡さないので、`views` から漏れることはない
- 司会者かどうかは、送られてきた値ではなく、`enter` でトークンを確かめた席で決める
- トークンや記録をログに出さない
- ファイルのアップロードなど、Socket.IO を通らない処理は、`startServer` の `handleRequest(req, res, rooms)` で受ける。画面より先に呼ばれ、自分で返事をしたら `true` を返す。司会者かどうかは `rooms.isHost(コード, トークン)` で確かめ、状態は `rooms.update(コード, (state, context) => {})` で変える。画面側のトークンは `createPartyClient` の `hostToken(コード)` で取り出し、URL ではなくヘッダーに入れて送る

## 8. 上限

| 項目 | 値 | 場所 |
| --- | --- | --- |
| 参加者 | 60人 | `shared/constants.mjs` |
| ニックネーム | 12文字 | `shared/constants.mjs` |
| 種目の時間 | 20〜40秒 | `server/events/` の各ファイル |
| 部屋の数 | 1000。`maxRooms` で減らせる | party-kit |
| 部屋の期限 | 最後の操作から6時間 | party-kit |
| 1回に送れる大きさ | 16KB | party-kit |
| 返事を待つ時間 | 6秒 | party-kit |

## 9. 素材

音声・画像・フォントは、再配布できると確認した素材だけを入れる。リポジトリに入れること自体が再配布になるため、「無料で使える」だけでは足りない。
同じフォルダに `CREDITS.md` を置き、ファイル名、作者、入手元、ライセンス、改変の内容、確かめた日を書く。効果音は効果音ラボの素材で、`public/audio/CREDITS.md` に書いてある。絵は SVG。

## 10. テスト

`npm test` で `test/**/*.test.mjs` を動かす。サーバーを立てずに `game` を直接呼ぶ。次は必ず書く。

- 始めから終わりまでの流れ
- 問題と記録が、早すぎる時と、ほかの役割に届かないこと
- 種目ごとの、正しい記録とありえない記録
- 場面に合わない操作と、おかしな入力を断ること

部屋、認証、再接続は party-kit のテストで確かめている。

## 11. 起動と配布

| 環境変数 | 意味 |
| --- | --- |
| `PORT` | ポート。初めは 3000 |
| `SSL_KEY_FILE`、`SSL_CERT_FILE` | 両方あれば https で起動する |
| `DATA_DIR` | 部屋の保存先。初めは `data/`。ハブからなら、その中をゲーム名で分ける |
| `NODE_ENV` | `npm start` が `production` にする |
| `BASE_PATH`、`HOST` | ハブが入れる。手では使わない |

- `npm run dev` は、画面を Vite でその場で変換し、直すとすぐ反映する。画面も Socket.IO も1つのポートで動き、スマホからも開ける。`server/` を直したときは起動し直す。部屋は残る
- 会場では `npm run build` と `npm start` を使う。`dist/` を配るだけなので軽い
- 画面のスリープ防止や傾きセンサーは、https でないと使えない。会場で使うなら、証明書を作って環境変数で渡す。証明書と鍵はコミットしない
- 外部のサービスに置くときは、WebSocket が使えて、1台で動き続けるものを選ぶ。静的な配信や、リクエストごとに起動する環境では動かない
- `SIGTERM` か `SIGINT` で、部屋を保存し、接続を閉じて終わる

## 12. ハブで動かす

リポジトリのハブ（`hub/`）は、全ゲームを1つのアドレスにまとめ、このゲームを `/<フォルダ名>` で動かす。一覧に出す内容と起動するファイルは、`package.json` の `hub` に書く。`hub` を消すと一覧に載らない。

| 項目 | 内容 |
| --- | --- |
| `title`、`description`、`people` | 題名、短い説明、人数の目安 |
| `note` | 始める前に知っておくこと。なくてもよい |
| `server` | 起動するファイル |
| `links` | 一覧のボタン。`{ label, path }` で、先頭が主なボタンになる |

- ハブ用のビルドでは `BASE_PATH` に `/<フォルダ名>` が入り、結果は `dist-hub` に分かれる。単独のときは空で、`dist` に入る
- `navigate`、`<Link>`、`playerUrl`、Socket.IO には party-kit が `/<フォルダ名>` を付ける。それ以外の `<a href>`、`fetch`、`new Audio`、`public/` のファイルは `withBase("/…")` で囲む。サーバー側では `process.env.BASE_PATH` を付ける。`handleRequest` に届く `req.url` には付いたままになっている
- ハブは一度に1作だけ動かす。ほかのゲームに替わるか終了すると、`SIGTERM` で止まる。部屋は保存されるので、開き直すと続けられる
- 止まった後は、開いたままの画面が再接続を試みても動き出さない。画面を読み込み直すと、案内のページになる
