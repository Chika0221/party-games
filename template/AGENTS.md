<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

`node_modules/next` がこのフォルダにないときは、リポジトリの根元の `node_modules/next` を見る。版は `npm ls next` で確かめる。

基本的に日本語で回答してください。

## 先に読むもの

- `docs/specification.md`: このゲームの決まり。空欄や未決の項目は、推測で埋めずに確認する
- `docs/implementation.md`: 作り、通信、守ること

## 作業の順番

1. 決まりが変わるなら、先に `docs/specification.md` を直す
2. `shared/types.ts` に、画面へ届く内容を書く
3. `server/game.mjs` に決まりを実装し、`test/game.test.mjs` で確かめる
4. 画面（`app/admin`、`app/player`、`app/projector`）を作る
5. 作りや通信が変わったら `docs/implementation.md` も直す

## 守ること

- 発表前の回答など、見せてはいけない情報は、画面で隠すのではなく `views` に入れない。`test/game.test.mjs` に、届かないことのテストを書く
- ゲームの決まりはサーバーで確かめる。画面の `disabled` や `maxLength` は案内でしかない
- `server/game.mjs` に通信の処理を書かない。部屋・認証・再接続は `party-kit` が受け持つ
- `party-kit` を直すと他のゲームにも影響する。このゲームだけの都合は、このフォルダの中で解決する
- 音声・画像・フォントは、再配布できると確認した素材だけを入れ、出どころを同じフォルダの `CREDITS.md` に書く
- 個人のパス、メールアドレス、実際のIPアドレス、合言葉をファイルに書かない

## 確認

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

画面を変えたら、司会者・参加者・大画面を同時に開き、参加から発表までと、参加者の再読み込みを確かめる。
