import { GAME_DESCRIPTION, GAME_TITLE } from "@/shared/constants.mjs";
import { CodeForm } from "./components/RoomGate";
import { CreateRoom } from "./CreateRoom";

export default function Home() {
  return (
    <main className="mx-auto grid max-w-md gap-5 p-4 pt-12">
      <header>
        <h1 className="text-4xl">{GAME_TITLE}</h1>
        <p className="mt-2">{GAME_DESCRIPTION}</p>
      </header>
      <section className="box grid gap-3">
        <h2 className="text-xl">参加する</h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="box grid gap-3">
        <h2 className="text-xl">司会をする</h2>
        <CreateRoom />
      </section>
    </main>
  );
}
