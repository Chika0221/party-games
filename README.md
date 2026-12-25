# AIのふり大喜利（仮称: oogiri-live）

会場に集まった人たちが、AI になりきって質問に答える大喜利アプリです。仕様は [docs/specification.md](docs/specification.md) にあります。

今できるのは、ルームの作成、QR コードでの参加、参加者の管理までです。質問・回答・評価はまだありません。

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

## 構成

| 場所 | 内容 |
| --- | --- |
| `shared/` | 画面とサーバーで共有する通信の型、文字数などの決まり |
| `server/game/` | ルームの状態と規則（通信に依存しない） |
| `server/realtime.ts` | Socket.IO の受信値の検証と配信 |
| `server/app.ts` | 画面の配信、`/healthz` |
| `client/src/` | 画面（React + Tailwind CSS） |
| `tests/` | 規則の単体テストと、サーバーにつなぐ結合テスト |

状態はメモリにだけ持つので、サーバーを止めるとルームは消えます。
