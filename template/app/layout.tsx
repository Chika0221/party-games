import type { Metadata } from "next";
import { GAME_DESCRIPTION, GAME_TITLE } from "@/shared/constants.mjs";
import "./globals.css";

export const metadata: Metadata = {
  title: GAME_TITLE,
  description: GAME_DESCRIPTION,
  robots: { index: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
