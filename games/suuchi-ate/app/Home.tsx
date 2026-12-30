import { GAME_DESCRIPTION } from "@/shared/constants.mjs";
import { Logo } from "./components/Marks";
import { CodeForm } from "./components/RoomGate";
import { CreateRoom } from "./CreateRoom";

export function Home() {
  return (
    <main className="mx-auto grid max-w-md gap-5 p-4 pt-12">
      <header>
        <Logo as="h1" />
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
