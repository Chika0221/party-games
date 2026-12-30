import { GAME_DESCRIPTION } from "@/shared/constants.mjs";
import { CodeForm } from "./components/RoomGate";
import { Logo } from "./components/Side";
import { CreateRoom } from "./CreateRoom";

export function Home() {
  return (
    <main className="home">
      <header>
        <h1><Logo /></h1>
        <p>{GAME_DESCRIPTION}</p>
      </header>
      <section className="panel">
        <h2>参加する</h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="panel">
        <h2>司会をする</h2>
        <CreateRoom />
      </section>
    </main>
  );
}
