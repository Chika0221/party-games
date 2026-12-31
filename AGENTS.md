# party-games

基本的に日本語で回答してください。

準備、起動、開発の流れは [README.md](README.md) にある。ゲームを足したり、コマンドを変えたりしたら README も直す。

## 構成

- `packages/party-kit`: 共通部品。ゲーム固有の決まりは入れない
- `template`: 新作のひな形。`npm run new -- <名前>` で `games/<名前>` に複製する
- `games/*`: 各ゲーム。独自の `AGENTS.md` があれば、それも読む
- `hub`: 全ゲームを1つのポートで動かす入口。ゲームごとに子プロセスを起動して中継する。Render の設定は `render.yaml`
- `scripts`: リポジトリ全体の道具

画面は React + Vite、サーバーは Node.js + Socket.IO。oogiri-live 以外は party-kit を使う。oogiri-live は React の版が違うため workspaces に入れず、party-kit も読み込まない。中で `npm ci` して使う。部屋コードや保存の決まりは party-kit と同じにしてあるので、片方を変えたらもう片方もそろえる。

## 標準の方式

どのゲームも、次の形にそろえる。

- トップで部屋を作り、参加者は4文字の部屋コードかQRコードで入る
- 画面は `/admin`（司会）、`/projector`（大画面）、`/player`（参加者）。部屋は `?room=コード` で渡す
- 司会ができるのは、部屋を作った端末だけ。サーバーがトークンで確かめる
- 切断や再読み込みをしても、同じ端末なら自動で復帰する
- 部屋は `data/` に保存し、サーバーを起動し直しても続きから遊べる
- 出題数や回数を決めるゲームは、決まった数のボタンでも、1つずつの増減でも選べるようにする（party-kit の `CountPicker`）
- 音は大画面だけで、はじめから鳴る設定にする。消音もできるようにする（party-kit の `createSound` と `SoundButton`）

## 決まり

- 依存はリポジトリの根元で `npm install` する。party-kit と、それを使うゲームは、React を同じ版にそろえる。ずれると React が二重に読み込まれて画面が動かない
- workspaces のゲームには `package-lock.json` を置かない（根元の1つだけを使う）
- どのゲームも、単独（`/`）とハブ（`/<ゲーム名>`）の両方で動くようにする。party-kit の `Link`・`navigate`・`playerUrl` 以外で URL を書くところ（`<a href>`、`fetch`、`Audio`、サーバーの経路）には、画面なら `withBase`、サーバーなら `BASE_PATH` を付ける。詳しくは `template/docs/implementation.md` の「ハブで動かす」
- 同じアドレスに全ゲームが載るので、localStorage と sessionStorage のキーはゲーム名で始める。例外は、ハブで次のゲームへ移るために全ゲームで共有する `party-games:party`（司会者の印）と `party-games:name`（参加者の名前）だけ
- ハブは無料プランの512MBで、1作ずつ動かす前提。GET だけでゲームを起動・停止させない
- 次の部屋へ移る判断は、party-kit の `client/follow.mjs` と oogiri-live の `client/src/lib/follow.ts` に同じものがある。片方を変えたらもう片方もそろえる
- party-kit に入れるのは、複数のゲームで実際に使うものだけにする
- party-kit を変えたら、template と、party-kit を使う全ゲームのテストとビルドを通す。通信やAPIが変わるなら `template/docs/implementation.md` も直す
- template を変えたら、`npm run new` で仮のゲームを作ってビルドできるか確かめ、仮のゲームは消す

## 公開リポジトリとしての決まり

- 個人のパス、メールアドレス、実際のIPアドレス、合言葉、鍵を、コード・文書・コミット文に書かない
- 音声・画像・フォントは、再配布できると確認した素材だけを入れ、出どころを同じフォルダの `CREDITS.md` に書く。手本は `games/oogiri-live/client/src/assets/sounds/CREDITS.md`。効果音ラボの素材は、加工したものの再配布が禁止なので、元のファイルのまま入れ、`createSound` の表で整える。「無料で使える」だけでは再配布できるとは限らない

## 確認

```bash
npm run lint -w <名前>
npm run typecheck -w <名前>   # build は型を確かめないので、必ず通す
npm test -w <名前>
npm run build -w <名前>
npm test -w party-hub             # hub を変えたとき
npm run hub:build && npm run hub:start   # URL、通信、起動の処理を変えたとき
```
