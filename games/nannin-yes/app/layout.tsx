import type { Metadata, Viewport } from "next";
import "@fontsource/biz-udpgothic/400.css";
import "@fontsource/biz-udpgothic/700.css";
import "@fontsource/zen-kaku-gothic-new/500.css";
import "@fontsource/zen-kaku-gothic-new/700.css";
import "@fontsource/zen-kaku-gothic-new/900.css";
import "@fontsource/barlow-condensed/latin-500.css";
import "@fontsource/barlow-condensed/latin-700.css";
import { TapFeedback } from "./components/TapFeedback";
import "./globals.css";

export const metadata: Metadata = {
  title: "なんにんイエス？",
  description: "会場の何人が YES と答えたかを当てるゲーム",
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: "#ffd21f" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>
        {children}
        <TapFeedback />
      </body>
    </html>
  );
}
