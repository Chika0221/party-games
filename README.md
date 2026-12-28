# party-games

会場のみんなで遊ぶ、ブラウザゲームのリポジトリです。司会者の端末・大画面・参加者のスマホを Socket.IO でつなぎ、リアルタイムに進めます。

- [ゲーム一覧](#ゲーム一覧)
- [はじめかた](#はじめかた)
- [新しいゲームを作る](#新しいゲームを作る)
- [開発のしかた](#開発のしかた)
- [会場で動かす](#会場で動かす)
- [困ったとき](#困ったとき)
- [ライセンス](#ライセンス)

## ゲーム一覧

| ゲーム | 内容 | 使うもの | テスト |
| --- | --- | --- | --- |
| [asasore](games/asasore) | 朝それ。お題に答えて正解を決める | Next.js | なし |
| [oogiri](games/oogiri) | 大喜利。回答して投票する | Next.js | なし |
| [attack25](games/attack25) | アタック25形式の早押しクイズ | Next.js | あり |
| [nannin-yes](games/nannin-yes) | なんにんイエス？ YES の人数を当てる | Next.js | あり |
| [ishin-panel](games/ishin-panel) | 以心伝心パネル。味方とそろえる陣取り | Next.js | あり |
| [oogiri-live](games/oogiri-live) | AIのふり大喜利 | Vite | あり |

どれも元のコードのまま取り込んだもので、まだ party-kit を使っていません。遊び方は各ゲームの README か `docs/specification.md` にあります。

## はじめかた

Node.js 22 以上が必要です（oogiri-live だけは 26）。

```bash
git clone https://github.com/Chika0221/party-games.git
cd party-games
npm install                # 全ゲーム分がまとめて入る
npm run dev -w nannin-yes  # http://localhost:3000
```

`-w` の後ろを変えると、ほかのゲームが動きます。同時に動かすときは `PORT=3001 npm run dev -w oogiri` のようにポートを分けます。

oogiri-live は React の版が違うため、別に準備します。

```bash
cd games/oogiri-live
npm ci
npm run dev                # http://localhost:5173
```

## フォルダ構成

```
packages/party-kit/   共通部品。起動、部屋の作成・参加・再接続、司会者の認証、QRコード
template/             新しいゲームのひな形。このままでも小さなゲームとして動く
games/                各ゲーム
scripts/              リポジトリ全体の道具
AGENTS.md             AI エージェントに守ってもらう決まり
```

## 新しいゲームを作る

```bash
npm run new -- my-game     # template を games/my-game に複製
npm install
npm run dev -w my-game
```

名前に使えるのは、英小文字・数字・ハイフンです。できたら、次の順に進めます。

1. `docs/specification.md` に、遊び方、場面の流れ、見せる情報と隠す情報を書く
2. `shared/constants.mjs` の `GAME_TITLE` と上限を変える
3. `shared/types.ts` に、画面へ届く内容の型を書く
4. `server/game.mjs` に決まりを実装し、`test/game.test.mjs` で確かめる
5. `app/admin`（司会者）、`app/player`（参加者）、`app/projector`（大画面）を作る
6. 上のゲーム一覧に追加する

作りと通信の説明は、ゲームに同梱される `docs/implementation.md`（[ひな形](template/docs/implementation.md)）にあります。AI に頼むときは、先に 1 を埋めておくと、同梱の `AGENTS.md` と合わせて読んで進められます。

## 開発のしかた

### 流れ

1. `main` から作業用のブランチを作る
2. 決まりが変わるなら、先に `docs/specification.md` を直す
3. 実装し、下の確認を通す
4. 目的ごとにコミットを分け、`main` へのプルリクエストを出す。コミット文とプルリクエストは日本語で書く

作者は [GitButler](https://gitbutler.com/) を使っています。普通の Git でもかまいません。

### 確認

| コマンド | 内容 | 使えるもの |
| --- | --- | --- |
| `npm test -w <名前>` | テスト | テストが「あり」のゲーム、`party-kit`、`game-template` |
| `npm run lint -w <名前>` | 静的検査 | oogiri-live 以外 |
| `npm run typecheck -w <名前>` | 型検査 | `party-kit`、`game-template`、ひな形から作ったゲーム |
| `npm run build -w <名前>` | 本番用ビルド。Next.js のゲームは型検査も兼ねる | `party-kit` 以外 |

`-w <名前>` を外すと、workspaces 全部が対象です。oogiri-live は含まれないので、`games/oogiri-live` の中で `npm test`、`npm run typecheck`、`npm run build` を使います。

asasore の lint には、エラーが3件残っています（`react-hooks/set-state-in-effect`）。このため `npm run lint` を全体にかけると失敗します。

画面を変えたら、司会者・参加者・大画面を同時に開き、参加から発表までと、参加者の再読み込みを確かめます。

### 守ること

- 発表前の回答など、隠す情報は画面で隠すのではなく、サーバーから送らない
- `party-kit` には、複数のゲームで実際に使うものだけを入れる。変えたら `template` と、`party-kit` を使うゲームのテストとビルドを通す
- 依存は根元で `npm install` する。workspaces のゲームに `package-lock.json` を置かない
- React の版はそろえる。ずれると二重に読み込まれ、画面が動かない
- 公開リポジトリなので、個人のパス、メールアドレス、実際のIPアドレス、鍵を書かない
- 音声・画像・フォントは、再配布できると確かめたものだけを入れ、出どころを `CREDITS.md` に書く

### 道具

`node scripts/make-buzzer-sounds.mjs <出力先>` で、早押し音と不正解音の WAV を計算で作れます。attack25 の音はこれで作っています。

## 会場で動かす

```bash
npm run build -w nannin-yes
npm start -w nannin-yes    # ポートを変えるときは PORT=4000 npm start -w nannin-yes
```

1. パソコンとスマホを同じ Wi-Fi につなぐ
2. 司会者の端末でも、`localhost` ではなく `http://<パソコンのIPアドレス>:3000` を開く。oogiri、nannin-yes、ishin-panel、ひな形から作ったゲームは、起動時に「同じ Wi-Fi から」として表示する
3. 部屋を作り、大画面を映して、スマホから入ってもらう

- 部屋はサーバーのメモリにあり、止めると消えます。nannin-yes だけは `data/` に保存し、起動し直すと続きから遊べます
- サーバーは1台で動かします。外部に置くときは、WebSocket が使えて動き続けるサービスを選びます
- 画面のスリープ防止や傾きセンサーには https が必要です。oogiri と、ひな形から作ったゲームは、環境変数 `SSL_KEY_FILE` と `SSL_CERT_FILE` に証明書を渡すと https で動きます（作り方は [oogiri の README](games/oogiri/README.md)）

## 困ったとき

| 症状 | 確かめること |
| --- | --- |
| スマホからつながらない | 同じ Wi-Fi か、ファイアウォールでポートが開いているか。来客用 Wi-Fi は端末どうしの通信を止めることがある |
| QRコードを読んでも開けない | `localhost` で開いていないか。IPアドレスで開き直す |
| スマホで画面は出るが動かない | `npm run dev` ではなく、`npm run build` と `npm start` で動かす |
| `EADDRINUSE` と出る | ポートが使用中。`PORT=3001` のように変える |
| 司会者の画面に入れない | nannin-yes、ishin-panel、ひな形から作ったゲームは、部屋を作った端末とブラウザでしか司会できない |

## ライセンス

コードは [MIT License](LICENSE) です。attack25 の効果音は自作なので、MIT に含みます。次のものは例外です。

| もの | 扱い |
| --- | --- |
| `games/nannin-yes/public/audio/` の3音 | MIT の対象外。[効果音ラボ](https://soundeffect-lab.info/) の規約に従う。音声だけの再配布はできない（[CREDITS.md](games/nannin-yes/public/audio/CREDITS.md)） |
| `games/oogiri-live/client/src/assets/sounds/` の音 | CC0 1.0（[CREDITS.md](games/oogiri-live/client/src/assets/sounds/CREDITS.md)） |
| `games/oogiri-live/client/src/components/ui/` | [shadcn/ui](https://github.com/shadcn-ui/ui) のコードをもとにしている。shadcn/ui も MIT |
