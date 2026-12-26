import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 上の階層にある別の package-lock.json を、このアプリの根元と間違えないようにする。
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
