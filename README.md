# party-games

会場のみんなで遊ぶ、ブラウザゲームのリポジトリです。司会者・大画面・参加者のスマホを Socket.IO でつなぎます。

| 場所 | 中身 |
| --- | --- |
| [packages/party-kit](packages/party-kit) | 共通部品。サーバーの起動、部屋の作成・参加・再接続、司会者の認証、QRコード |
| [template](template) | 新しいゲームのひな形。小さなゲームとして動く |
| [games/asasore](games/asasore) | 朝それ（Next.js） |
| [games/oogiri](games/oogiri) | 大喜利（Next.js） |
| [games/attack25](games/attack25) | アタック25形式の早押しクイズ（Next.js） |
| [games/nannin-yes](games/nannin-yes) | なんにんイエス？（Next.js） |
| [games/oogiri-live](games/oogiri-live) | AIのふり大喜利（Vite） |

取り込んだゲームは元のコードのままで、まだ party-kit を使っていません。

## 準備

Node.js 22 以上が必要です（oogiri-live だけは 26）。

```bash
npm install
```

oogiri-live は React の版が違うので workspaces に入れていません。`games/oogiri-live` の中で `npm ci` してください。

## 新しいゲームを作る

```bash
npm run new -- my-game     # template を games/my-game に複製
npm install
npm run dev -w my-game     # http://localhost:3000
```

続けて `games/my-game/docs/specification.md` に仕様を書きます。通信や画面の作りは `docs/implementation.md` にあります。

## 会場で動かす

```bash
npm run build -w my-game
npm start -w my-game       # ポートを変えるときは PORT=4000 npm start -w my-game
```

起動時に出る「同じ Wi-Fi から」のURLを、司会者の端末でも開いてください。`localhost` で開くと、QRコードもスマホからはつながらないURLになります。

## 確認

```bash
npm test -w party-kit      # lint / typecheck も同じ形
npm test                   # workspaces 全部
```

## 道具

`node scripts/make-buzzer-sounds.mjs <出力先>` で、早押し音と不正解音の WAV を計算で作れます。attack25 の音はこれで作っています。

## ライセンス

コードは [MIT License](LICENSE) です。attack25 の効果音は自作なので、MIT に含みます。次のものは例外です。

| もの | 扱い |
| --- | --- |
| `games/nannin-yes/public/audio/` の3音 | MIT の対象外。[効果音ラボ](https://soundeffect-lab.info/) の規約に従う。音声だけの再配布はできない（[CREDITS.md](games/nannin-yes/public/audio/CREDITS.md)） |
| `games/oogiri-live/client/src/assets/sounds/` の音 | CC0 1.0（[CREDITS.md](games/oogiri-live/client/src/assets/sounds/CREDITS.md)） |
| `games/oogiri-live/client/src/components/ui/` | [shadcn/ui](https://github.com/shadcn-ui/ui) のコードをもとにしている。shadcn/ui も MIT |
