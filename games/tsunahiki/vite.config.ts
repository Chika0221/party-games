import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { GAME_DESCRIPTION, GAME_TITLE } from "./shared/constants.mjs";

// ハブ（hub/）から動かすときだけ、/ゲーム名 が入る。ビルドの結果は単独用と分ける。
const basePath = process.env.BASE_PATH ?? "";

export default defineConfig({
  base: `${basePath}/`,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": import.meta.dirname } },
  build: { outDir: basePath ? "dist-hub" : "dist" },
  // index.html の %GAME_TITLE% などに入る。
  define: {
    "import.meta.env.GAME_TITLE": JSON.stringify(GAME_TITLE),
    "import.meta.env.GAME_DESCRIPTION": JSON.stringify(GAME_DESCRIPTION),
  },
});
