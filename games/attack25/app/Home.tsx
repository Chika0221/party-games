import { Link } from "party-kit/client";
import { GAME_DESCRIPTION, GAME_TITLE } from "../shared/constants.mjs";
import { CodeForm } from "./components/RoomGate";
import { CreateRoom } from "./CreateRoom";

export function Home() {
  return (
    <main className="studio min-h-dvh flex flex-col items-center justify-center gap-6 p-4">
      <header className="text-center text-white">
        <h1 className="text-5xl font-black tracking-widest text-[#ffe9b0]">{GAME_TITLE}</h1>
        <p className="mt-2 font-bold">{GAME_DESCRIPTION}</p>
      </header>
      <section className="card">
        <h2 className="mb-4 text-xl font-black">参加する</h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="card">
        <h2 className="mb-4 text-xl font-black">司会をする</h2>
        <CreateRoom />
        <p className="mt-4 text-center text-sm">
          <Link href="/admin" className="underline">作った部屋の司会に戻る</Link>
        </p>
      </section>
    </main>
  );
}
