# party-games

会場のみんなで遊ぶ、ブラウザゲームのリポジトリです。司会者の端末・大画面・参加者のスマホを Socket.IO でつなぎ、リアルタイムに進めます。

- [ゲーム一覧](#ゲーム一覧)
- [はじめかた](#はじめかた)
- [新しいゲームを作る](#新しいゲームを作る)
- [開発のしかた](#開発のしかた)
- [会場で動かす](#会場で動かす)
- [1回のデプロイで全部を使う](#1回のデプロイで全部を使う)
- [困ったとき](#困ったとき)
- [ライセンス](#ライセンス)

## ゲーム一覧

| ゲーム | 内容 | 使うもの | テスト |
| --- | --- | --- | --- |
| [asasore](games/asasore) | 朝それ。お題に答えて正解を決める | party-kit | あり |
| [attack25](games/attack25) | アタック25形式の早押しクイズ | party-kit | あり |
| [nannin-yes](games/nannin-yes) | なんにんイエス？ YES の人数を当てる | party-kit | あり |
| [ishin-panel](games/ishin-panel) | 以心伝心パネル。味方とそろえる陣取り | party-kit | あり |
| [word-wolf](games/word-wolf) | ワードウルフ。1人だけ違う言葉を持つ「ウルフ」を会話で見つける | party-kit | あり |
| [usotsuki-jisho](games/usotsuki-jisho) | うそつき辞典。知らない言葉にうその意味を付け、本物を見抜く | party-kit | あり |
| [shosuha](games/shosuha) | 少数派サバイバル。2択で少ない側だけが生き残る | party-kit | あり |
| [tsunahiki](games/tsunahiki) | オーエス！綱引き。掛け声に合わせて連打し、赤組と白組で引き合う | party-kit | あり |
| [mini-games](games/mini-games) | 30秒ゲーセン。短いミニゲーム6種目の合計点で競う | party-kit | あり |
| [suuchi-ate](games/suuchi-ate) | だいたいクイズ。答えが数になる問題に、勘で近い数を答える | party-kit | あり |
| [saishou-no-kazu](games/saishou-no-kazu) | ひとりだけの数。だれともかぶらない一番小さい数を選ぶ | party-kit | あり |
| [nise-gaka](games/nise-gaka) | ニセ画家をさがせ！。1人1筆ずつ絵を描き、お題を知らない1人を当てる | party-kit | あり |
| [oogiri-live](games/oogiri-live) | AIのふり大喜利 | 独自の通信 | あり |

どのゲームも React + Vite の画面と、Node.js + Socket.IO のサーバーでできていて、入り方も同じです。遊び方は各ゲームの README か `docs/specification.md` にあります。

| 画面 | URL | 使う人 |
| --- | --- | --- |
| 入口 | `/` | 部屋を作る、または4文字の部屋コードで参加する |
| 司会 | `/admin?room=コード` | 部屋を作った端末のブラウザだけ |
| 大画面 | `/projector?room=コード` | 参加用のQRコードと部屋コードを映す |
| 参加者 | `/player?room=コード` | QRコードか部屋コードから入る |

切断や再読み込みをしても、同じ端末なら自動で続きに戻ります。

## はじめかた

Node.js 22 以上が必要です（oogiri-live だけは 26）。

```bash
git clone https://github.com/Chika0221/party-games.git
cd party-games
npm install                # 全ゲーム分がまとめて入る
npm run dev -w nannin-yes  # http://localhost:3000
```

`-w` の後ろを変えると、ほかのゲームが動きます。同時に動かすときは `PORT=3001 npm run dev -w attack25` のようにポートを分けます。

oogiri-live は React の版が違うため、別に準備します。

```bash
cd games/oogiri-live
npm ci
npm run dev                # http://localhost:5173
```

## フォルダ構成

```
packages/party-kit/   共通部品。起動、部屋の作成・参加・再接続・保存、司会者の認証、QRコード
template/             新しいゲームのひな形。このままでも小さなゲームとして動く
games/                各ゲーム
hub/                  全ゲームを1つのアドレスで動かす入口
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
2. `shared/constants.mjs` の `GAME_TITLE` と上限、`package.json` の `hub`（一覧に出す題名・説明・種類・人数・遊び方）を変える。一覧の絵は `hub.svg` に描く
3. `shared/types.ts` に、画面へ届く内容の型を書く
4. `server/game.mjs` に決まりを実装し、`test/game.test.mjs` で確かめる
5. `app/admin`（司会者）、`app/player`（参加者）、`app/projector`（大画面）を作る
6. 上のゲーム一覧に追加する。ハブの一覧には、`package.json` の `hub` があれば自動で載る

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
| `npm test -w <名前>` | テスト | oogiri-live 以外 |
| `npm run lint -w <名前>` | 静的検査 | oogiri-live と `party-hub` 以外 |
| `npm run typecheck -w <名前>` | 型検査 | oogiri-live 以外 |
| `npm run build -w <名前>` | 本番用ビルド。型検査はしない | oogiri-live、`party-kit`、`party-hub` 以外 |

`-w <名前>` を外すと、workspaces 全部が対象です。oogiri-live は含まれないので、`games/oogiri-live` の中で `npm test`、`npm run typecheck`、`npm run build` を使います。

画面を変えたら、司会者・参加者・大画面を同時に開き、参加から発表までと、参加者の再読み込みを確かめます。

### 守ること

- 発表前の回答など、隠す情報は画面で隠すのではなく、サーバーから送らない
- `party-kit` には、複数のゲームで実際に使うものだけを入れる。変えたら `template` と、`party-kit` を使うゲームのテストとビルドを通す
- URL を自分で組み立てるところには `BASE_PATH` を付ける。付けないとハブで動かない（[説明](template/docs/implementation.md)）
- 依存は根元で `npm install` する。workspaces のゲームに `package-lock.json` を置かない
- React の版はそろえる。ずれると二重に読み込まれ、画面が動かない
- 公開リポジトリなので、個人のパス、メールアドレス、実際のIPアドレス、鍵を書かない
- 音声・画像・フォントは、再配布できると確かめたものだけを入れ、出どころを `CREDITS.md` に書く

## 会場で動かす

```bash
npm run build -w nannin-yes
npm start -w nannin-yes    # ポートを変えるときは PORT=4000 npm start -w nannin-yes
```

1. パソコンとスマホを同じ Wi-Fi につなぐ
2. 司会者の端末でも、`localhost` ではなく `http://<パソコンのIPアドレス>:3000` を開く。URLは、起動時に「同じ Wi-Fi から」として表示する
3. 部屋を作り、大画面を映して、スマホから入ってもらう

- 部屋は各ゲームの `data/` に保存し、サーバーを起動し直すと続きから遊べます。最後の操作から6時間で消えます。attack25 にアップロードした素材だけは保存しません
- 保存先は `DATA_DIR` で変えられます。中には司会者の合言葉や発表前の回答が入るので、公開しないでください
- サーバーは1台で動かします。外部に置くときは、WebSocket が使えて動き続けるサービスを選びます
- 画面のスリープ防止や傾きセンサーには https が必要です。oogiri-live 以外は、[mkcert](https://github.com/FiloSottile/mkcert) などで作った証明書を渡すと https で動きます。スマホにも、`mkcert -CAROOT` の場所にある `rootCA.pem` を入れて信頼させます。証明書と鍵はコミットしません

```bash
mkcert -install
mkcert -key-file key.pem -cert-file cert.pem <パソコンのIPアドレス> localhost
SSL_KEY_FILE="$PWD/key.pem" SSL_CERT_FILE="$PWD/cert.pem" npm start -w asasore
```

## 1回のデプロイで全部を使う

ハブ（`hub/`）を使うと、1つのアドレスで全ゲームを遊べます。トップに一覧が出て、選んだゲームが `/nannin-yes` のような場所で動きます。

### 手元で試す

```bash
npm install
npm run hub:build          # 全ゲームをハブ用にビルドする。oogiri-live の準備も含む
npm run hub:start          # http://localhost:3000
```

Node.js 26 が必要です。ハブ用のビルドは `dist-hub` に入り、1作ずつ動かすときのビルドとは混ざりません。

### Render に置く

無料プランで、一度に1作ずつ遊ぶ使い方を想定しています。設定は [render.yaml](render.yaml) にあります。

1. [Render](https://dashboard.render.com/) で「New」→「Blueprint」を選び、このリポジトリをつなぐ
2. 使うブランチを選び、内容を確かめて作成する
3. ビルドが終わったら、表示された `https://〜.onrender.com` を開く

ブランチに push すると自動でデプロイされ、部屋はすべて消えます（無料プランではファイルが残らないため）。遊ぶ日は push を避けるか、Render の画面で自動デプロイを止めてください。

### 使い方

1. **始める数分前に**一覧を開く。無料プランは15分アクセスがないと止まり、次に開くと1分ほどかかる
2. 遊ぶゲームのボタンを押す。準備中の画面が出て、動いたら切り替わる
3. 部屋を作って大画面を映し、参加者に入ってもらう
4. 終わったら、一覧の「〈ゲーム名〉を終了する」を押す。すぐに次のゲームを開ける
5. 次のゲームで部屋を作ると、参加者のスマホと大画面が、自動でその部屋へ移る。名前も入力済みになるので、参加者は「参加する」を押すだけでよい

- 動かせるのは一度に1作です。同じゲームの中なら、部屋はいくつでも作れます（ATTACK 25 だけは同時に1部屋。遊び終わったら司会の画面で「部屋を閉じる」を押す。閉じ忘れても、誰もつながっていない状態が10分続けば、次の部屋を作れる）
- 誰かがつながっている間は、別のゲームを開こうとしても替わりません。全員が画面を閉じてから3分たつと、確認のうえで替えられます
- **一覧を開ける人は誰でも、動いているゲームを終了できます。** 押すと、つながっている台数を見せて確かめます。参加者には一覧ではなく、大画面のQRコードから入ってもらってください
- 終了したゲームは、参加者の画面が開いたままでも、勝手には動き出しません
- 自動で移るのは、司会者が**同じ端末の同じブラウザ**で次の部屋を作ったときです。ほかの司会者の部屋の参加者は動きません
- 参加者は、画面を開いたまま待ちます。画面を消していた人は、つけ直したときに移ります。待てるのは1時間ほどで、それより空いたときや、サーバーが止まったあとは、QRコードから入り直してください
- 同じゲームで部屋を作り直したときも移ります。前の部屋の司会の画面を別のタブで開いたままだと、続けているとみなして移りません

### 部屋が消えるとき

- 最後の操作から6時間たったとき
- 15分アクセスがなく、Render が止まったとき。誰かが画面を開いていて通信が続いていれば止まりません
- 新しくデプロイしたとき、Render がサーバーを入れ替えたとき

ゲームを終了したり、別のゲームに替えたり、30分使わずに止まったりしても、部屋はファイルに残ります。一覧から開き直すと、同じ端末で続けられます。

### 設定

| 環境変数 | 初めの値 | 意味 |
| --- | --- | --- |
| `PORT` | 3000 | ハブのポート。Render では自動で入る |
| `HUB_MAX_GAMES` | 1 | 同時に動かすゲームの数 |
| `HUB_GRACE_MINUTES` | 3 | 誰もいなくなってから、別のゲームに替えられるまでの分数 |
| `HUB_IDLE_MINUTES` | 30 | 使われないゲームを自動で止めるまでの分数。0 で止めない |
| `DATA_DIR` | 各ゲームの `data/` | 部屋の保存先。ゲームごとのフォルダに分かれる |

### メモリの目安

ハブをローカルで動かし、参加者30人分の接続をつないで測った、ハブとゲームの合計です（2026-12-28、Linux、PSS）。

| 状態 | 使用量 |
| --- | --- |
| asasore、attack25、ishin-panel、nannin-yes | 約95〜110MB |
| oogiri-live | 約130MB |
| attack25 に素材を上限（120MB）近くまで入れたとき（512MBに制限して測定） | 約300MB |

2作同時は測っていません。attack25 の素材を使うと余裕が減るので、512MBでは1作のままにしてください。

## 困ったとき

| 症状 | 確かめること |
| --- | --- |
| スマホからつながらない | 同じ Wi-Fi か、ファイアウォールでポートが開いているか。来客用 Wi-Fi は端末どうしの通信を止めることがある |
| QRコードを読んでも開けない | `localhost` で開いていないか。IPアドレスで開き直す |
| スマホで画面は出るが動かない | `npm run dev` ではなく、`npm run build` と `npm start` で動かす |
| `EADDRINUSE` と出る | ポートが使用中。`PORT=3001` のように変える |
| 「いま動いていません」と出る（ハブ） | 終了したか、使われずに止まっている。一覧から開き直す。部屋が見つからなければ作り直す |
| ハブで「起動できませんでした」と出る | `npm run hub:build` をしたか。Render ではログを見る |
| 司会者の画面に入れない | 部屋を作った端末とブラウザでしか司会できない |

## ライセンス

コードは [MIT License](LICENSE) です。次のものは例外です。

| もの | 扱い |
| --- | --- |
| `games/*/public/audio/` と `games/attack25/public/audios/` の音 | MIT の対象外。[効果音ラボ](https://soundeffect-lab.info/) の規約に従う。音声だけの再配布はできない（各フォルダの `CREDITS.md`） |
| `games/oogiri-live/client/src/assets/sounds/` の音 | CC0 1.0（[CREDITS.md](games/oogiri-live/client/src/assets/sounds/CREDITS.md)） |
| `games/oogiri-live/client/src/components/ui/` | [shadcn/ui](https://github.com/shadcn-ui/ui) のコードをもとにしている。shadcn/ui も MIT |
