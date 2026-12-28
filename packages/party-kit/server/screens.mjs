/** 画面のファイルを返す。本番はビルド済みのもの、開発中は Vite がその場で変換したもの。 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import sirv from "sirv";

/** @typedef {(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void} Handler */

/** @param {import("node:http").ServerResponse} res @param {number} status @param {string} text */
function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(text);
}

/**
 * ビルド済みの画面。/admin などファイルのない URL には index.html を返し、画面側で切り替える。
 * @param {{ dir: string, basePath?: string }} options basePath はハブから動かすときの /ゲーム名
 * @returns {Handler}
 */
export function serveBuilt({ dir, basePath = "" }) {
  const serve = sirv(dir, {
    single: true,
    // 起動時の一覧を使わず毎回ファイルを探すので、動かしたままビルドし直しても新しい画面を開ける。
    dev: true,
    etag: true,
    setHeaders(res, pathname) {
      // assets のファイル名には中身のハッシュが付くので、長く保存してよい。
      const immutable = pathname.startsWith("/assets/");
      res.setHeader("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
    },
  });
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Method Not Allowed");
    const [path] = (req.url ?? "/").split("?");
    if (basePath && path !== basePath && !path.startsWith(`${basePath}/`)) return sendText(res, 404, "Not Found");
    req.url = (req.url ?? "/").slice(basePath.length).replace(/^(?!\/)/, "/");
    serve(req, res, () => {
      if (existsSync(join(dir, "index.html"))) sendText(res, 404, "Not Found");
      else sendText(res, 503, "画面がビルドされていません。npm run build を実行してください");
    });
  };
}

/**
 * 開発用の画面。直すとすぐ反映される。vite はここでだけ読み込む。
 * @param {{ root: string, server: import("node:http").Server | import("node:https").Server }} options
 * @returns {Promise<{ handler: Handler, close: () => Promise<void> }>}
 */
export async function serveDev({ root, server }) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root,
    appType: "spa",
    server: {
      middlewareMode: true,
      // 反映の通信も同じポートを使う。
      hmr: { server },
      watch: { ignored: ["**/data/**"] },
      // data/ には司会者のトークンや発表前の回答が入る。Vite の初めの設定に data/ を足したもの。
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/data/**"] },
    },
  });
  return { handler: vite.middlewares, close: () => vite.close() };
}
