import { navigate } from "party-kit/client";
import { useState } from "react";
import { GAME_TITLE } from "@/shared/constants.mjs";
import { CodeForm, ErrorText } from "./components/RoomGate";
import { createRoom } from "./lib/party";

function CreateRoom() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    const reply = await createRoom();
    if (reply.ok) {
      navigate(`/admin?room=${reply.room}`);
    } else {
      setError(reply.message);
      setBusy(false);
    }
  }

  return (
    <>
      <button
        onClick={create}
        disabled={busy}
        className="bg-secondary-container brutal-border brutal-shadow brutal-interactive text-on-secondary-container font-bold text-2xl py-4 rounded-md disabled:opacity-50"
      >
        {busy ? "作成中…" : "部屋を作る"}
      </button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

export function Home() {
  return (
    <main className="flex-1 flex flex-col items-center justify-center p-4">
      <div className="bg-surface brutal-border brutal-shadow p-8 max-w-md w-full flex flex-col gap-8 rounded-xl">
        <h1 className="font-anton text-4xl sm:text-5xl text-center text-primary">{GAME_TITLE}</h1>
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-bold border-b-2 border-outline pb-2">参加する</h2>
          <CodeForm path="/player" label="参加する" />
        </section>
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-bold border-b-2 border-outline pb-2">司会をする</h2>
          <CreateRoom />
        </section>
      </div>
    </main>
  );
}
