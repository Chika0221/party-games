import { GAME_DESCRIPTION, GAME_TITLE } from "@/shared/constants.mjs";
import { Forest, Moon, Wolf } from "./components/Night";
import { CodeForm } from "./components/RoomGate";
import { CreateRoom } from "./CreateRoom";

export function Home() {
  return (
    <main className="home">
      <header>
        <div className="crest"><Moon /><Wolf /></div>
        <h1>{GAME_TITLE}</h1>
        <p>{GAME_DESCRIPTION}</p>
      </header>
      <section className="box">
        <h2>参加する</h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="box">
        <h2>司会をする</h2>
        <p>大画面と、1人1台のスマホを使います。3人から60人まで遊べます。</p>
        <CreateRoom />
      </section>
      <Forest />
    </main>
  );
}
