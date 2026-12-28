import { join } from "node:path";
import type { NextConfig } from "next";

// ハブ（hub/）から動かすときだけ、/ゲーム名 が入る。ビルドの結果は単独用と分ける。
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  basePath,
  distDir: basePath ? ".next-hub" : ".next",
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // リポジトリの根元。packages/party-kit を読み、上の階層にある無関係な package-lock.json は見ない。
  turbopack: { root: join(import.meta.dirname, "..") },
};

export default nextConfig;
