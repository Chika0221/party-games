import { Link, usePage } from "party-kit/client";
import { Home } from "./Home";
import { HostScreen } from "./admin/HostScreen";
import { PlayerScreen } from "./player/PlayerScreen";
import { ProjectorScreen } from "./projector/ProjectorScreen";

/** URL ごとの画面。/ゲーム名 は付けない。 */
const SCREENS: Record<string, React.ComponentType<{ code: string }>> = {
  "/admin": HostScreen,
  "/player": PlayerScreen,
  "/projector": ProjectorScreen,
};

export function App() {
  const { path, code } = usePage();
  if (path === "/") return <Home />;
  const Screen = SCREENS[path];
  // key を部屋ごとに変えて、前の部屋の表示や入力を残さない。
  if (Screen) return <Screen key={code} code={code} />;
  return (
    <main className="studio min-h-dvh grid content-center justify-items-center gap-4 p-4 text-white">
      <h1 className="text-2xl font-black">ページが見つかりません</h1>
      <Link href="/" className="underline">最初の画面へ</Link>
    </main>
  );
}
