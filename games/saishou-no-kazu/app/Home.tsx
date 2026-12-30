import { GAME_DESCRIPTION, GAME_TITLE } from "@/shared/constants.mjs";
import { Mark } from "./components/Rule";
import { CodeForm } from "./components/RoomGate";
import { CreateRoom } from "./CreateRoom";

export function Home() {
  return (
    <main className="home">
      <header>
        <Mark />
        <h1>{GAME_TITLE}</h1>
        <p>{GAME_DESCRIPTION}</p>
      </header>
      <section className="sheet">
        <h2>参加する</h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="sheet">
        <h2>司会をする</h2>
        <CreateRoom />
      </section>
    </main>
  );
}
