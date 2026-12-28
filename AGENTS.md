# party-games

基本的に日本語で回答してください。

準備、起動、開発の流れは [README.md](README.md) にある。ゲームを足したり、コマンドを変えたりしたら README も直す。

## 構成

- `packages/party-kit`: 共通部品。ゲーム固有の決まりは入れない
- `template`: 新作のひな形。`npm run new -- <名前>` で `games/<名前>` に複製する
- `games/*`: 各ゲーム。独自の `AGENTS.md` があれば、それも読む
- `hub`: 全ゲームを1つのポートで動かす入口。ゲームごとに子プロセスを起動して中継する。Render の設定は `render.yaml`
- `scripts`: リポジトリ全体の道具

`games/` の asasore・oogiri・attack25・nannin-yes・oogiri-live は元のリポジトリから履歴ごと取り込んだもので、party-kit を使っていない。oogiri-live は React の版が違うため workspaces に入れていない。中で `npm ci` して使う。

`games/ishin-panel` は履歴なしで取り込んだもので、こちらも party-kit をまだ使っていない。

## 決まり

- 依存はリポジトリの根元で `npm install` する。party-kit と、それを使うゲームは、React を同じ版にそろえる。ずれると React が二重に読み込まれて画面が動かない
- workspaces のゲームには `package-lock.json` を置かない（根元の1つだけを使う）。`next.config.ts` の `turbopack.root` はリポジトリの根元にする
- どのゲームも、単独（`/`）とハブ（`/<ゲーム名>`）の両方で動くようにする。Next.js の `Link` と `router` 以外で URL を書くところ（`<a href>`、`fetch`、`Audio`、`io()`、QRコード、サーバーの経路）には `BASE_PATH` を付ける。詳しくは `template/docs/implementation.md` の「ハブで動かす」
- 同じアドレスに全ゲームが載るので、localStorage と sessionStorage のキーはゲーム名で始める
- ハブは無料プランの512MBで、1作ずつ動かす前提。GET だけでゲームを起動・停止させない
- party-kit に入れるのは、複数のゲームで実際に使うものだけにする
- party-kit を変えたら、template と、party-kit を使う全ゲームのテストとビルドを通す。通信やAPIが変わるなら `template/docs/implementation.md` も直す
- template を変えたら、`npm run new` で仮のゲームを作ってビルドできるか確かめ、仮のゲームは消す

## 公開リポジトリとしての決まり

- 個人のパス、メールアドレス、実際のIPアドレス、合言葉、鍵を、コード・文書・コミット文に書かない
- 音声・画像・フォントは、再配布できると確認した素材だけを入れ、出どころを同じフォルダの `CREDITS.md` に書く。手本は `games/oogiri-live/client/src/assets/sounds/CREDITS.md`。「無料で使える」だけでは再配布できるとは限らない

## 確認

```bash
npm run lint -w <名前>
npm run typecheck -w <名前>   # party-kit、template、template から作ったゲームだけ
npm test -w <名前>
npm run build -w <名前>
npm test -w party-hub             # hub を変えたとき
npm run hub:build && npm run hub:start   # URL、通信、起動の処理を変えたとき
```
