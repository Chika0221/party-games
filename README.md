# AIのふり大喜利（仮称: oogiri-live）

会場に集まった人たちが、AI になりきって質問に答える大喜利アプリです。仕様は [docs/specification.md](docs/specification.md) にあります。

質問の投稿、回答、発表、「いいね」、総合結果まで、1ゲームを通して遊べます。発表と結果の演出はまだ簡単なものです。

## 遊び方

1. 司会がルームを作り、「大画面を開く」で QR コードを映す
2. 参加者がスマホで入り、「AIに聞きたいこと」を投稿する
3. 接続中の参加者が3人以上になったら、司会が質問を選ぶ。10秒後に回答が始まる
4. 60秒以内に答えた人がAI側（先着で、参加者の半分・最大8人）、ほかの人は人間側になる
5. 司会が回答を確かめて発表を始め、「次の回答へ」で進める。人間側は「いいね」を連打する
6. 結果のあと、次の質問を選ぶか「ゲームを終える」で総合結果を出す

## 必要なもの

Node.js 26 と npm

## 動かす

```sh
npm install
npm run build
npm start        # http://localhost:3000
```

ポートは環境変数 `PORT` で変えられます。

開発中は `npm run dev` を使い、http://localhost:5173 を開きます（画面とサーバーが同時に起動し、変更がすぐ反映されます）。

## スマホから参加する

1. PC とスマホを同じ Wi-Fi につなぐ
2. PC の IP アドレスを調べる（Linux なら `ip -4 addr`）
3. **PC のブラウザでも** `http://<PCのIPアドレス>:3000` を開いて、ルームを作る（`npm run dev` のときは `:5173`）
4. 「大画面を開く」で出た QR コードを、スマホで読み取る

QR コードには、大画面を開いた URL のアドレスが入ります。`localhost` で開くと、スマホからは参加できません。つながらないときは、PC のファイアウォールで使うポートが開いているか確かめてください。

1台の PC で複数の参加者を試すときは、別のブラウザかプライベートウィンドウを使います。同じブラウザのタブは、同じ参加者として扱われます。

## 確認

```sh
npm run typecheck
npm test
```

50人が参加して「いいね」を連打したときの応答時間は、サーバーを起動してから次のコマンドで測れます。URL を省くと `http://localhost:3000` につなぎます。

```sh
npm run load -- http://localhost:3000
```

## 構成

| 場所 | 内容 |
| --- | --- |
| `shared/` | 画面とサーバーで共有する通信の型、文字数などの決まり |
| `server/game/room.ts` | ルームの状態と、参加・復帰・退出の規則 |
| `server/game/round.ts`、`scoring.ts` | ゲームの進行と、得点の規則 |
| `server/game/views.ts` | 役割ごとに、端末へ送る項目を選ぶ |
| `server/game/presetQuestions.ts` | 用意した質問集 |
| `server/realtime.ts` | Socket.IO の受信値の検証と配信 |
| `server/app.ts` | 画面の配信、`/healthz` |
| `client/src/` | 画面（React + Tailwind CSS） |
| `client/src/components/ui/` | [shadcn/ui](https://ui.shadcn.com/) の部品。`npx shadcn@latest add <部品名>` で足す |
| `tests/` | 規則の単体テストと、サーバーにつなぐ結合テスト |
| `scripts/load.ts` | 負荷の確認 |

`server/game/` の規則は通信・時計・乱数に依存せず、必要な値を引数で受け取ります。

状態はメモリにだけ持つので、サーバーを止めるとルームは消えます。
