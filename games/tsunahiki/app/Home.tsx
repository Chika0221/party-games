import { GAME_DESCRIPTION, GAME_TITLE } from "@/shared/constants.mjs";
import { CodeForm } from "./components/RoomGate";
import { TeamMark } from "./components/TeamMark";
import { CreateRoom } from "./CreateRoom";

export function Home() {
  return (
    <main className="mx-auto grid max-w-md gap-5 p-4 pt-10">
      <header className="home-head">
        <p aria-hidden="true"><TeamMark team="red" /><i /><TeamMark team="white" /></p>
        <h1 className="text-4xl">{GAME_TITLE}</h1>
        <p>{GAME_DESCRIPTION}</p>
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
