基本的に日本語で回答してください

- 遊び方と画面の決まりは `docs/specification.md`、見た目は `docs/DESIGN.md` にある。決まりが変わるなら先に直す
- 部屋・認証・再接続・保存は `party-kit` が受け持つ。作りと通信は、ひな形の `template/docs/implementation.md` と同じ
- オープン前の回答の本文は、画面で隠すのではなく `server/game.mjs` の `views` に入れない（本人だけは例外）
- 変えたら `npm run lint`、`npm run typecheck`、`npm test`、`npm run build` を通す
