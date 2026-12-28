import { defineConfig } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // このパッケージには Next.js のページがない。
  { rules: { "@next/next/no-html-link-for-pages": "off" } },
]);
