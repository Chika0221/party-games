import { join } from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 依存はリポジトリの根元に入る。上の階層にある無関係な package-lock.json は見ない。
  turbopack: { root: join(import.meta.dirname, "../..") },
};

export default nextConfig;
