import { GAME_DESCRIPTION } from "@/shared/constants.mjs";
import { Logo } from "./components/Logo";
import { Mark } from "./components/Mark";
import { CodeForm } from "./components/RoomGate";
import { CreateRoom } from "./CreateRoom";
import { EVENT_IDS } from "./events";

export function Home() {
  return (
    <main className="phone home">
      <header>
        <Logo as="h1" />
        <p>{GAME_DESCRIPTION}</p>
        <p className="home-marks">{EVENT_IDS.map((id) => <Mark key={id} id={id} />)}</p>
      </header>
      <section className="phone-card">
        <h2>参加する</h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="phone-card">
        <h2>司会をする</h2>
        <CreateRoom />
      </section>
    </main>
  );
}
