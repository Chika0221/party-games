import { CodeForm } from "./components/RoomGate";
import { Logo } from "./components/Marks";
import { CreateRoom } from "./CreateRoom";

export default function Home() {
  return (
    <main className="home">
      <section className="home-title">
        <Logo as="h1" />
      </section>
      <section className="home-join">
        <h2>
          参加する
        </h2>
        <CodeForm path="/player" label="参加する" />
      </section>
      <section className="home-host">
        <h2>
          司会をする
        </h2>
        <CreateRoom />
      </section>
    </main>
  );
}
