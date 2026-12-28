import type { Metadata, Viewport } from "next";
import "@fontsource/zen-kaku-gothic-new/500.css";
import "@fontsource/zen-kaku-gothic-new/700.css";
import "@fontsource/zen-kaku-gothic-new/900.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "以心伝心パネル",
  description: "味方とそろえて、敵とずらす陣取りゲーム",
  robots: { index: false },
};
export const viewport: Viewport = { themeColor: "#20242b" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
