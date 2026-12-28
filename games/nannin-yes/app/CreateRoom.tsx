import { navigate } from "party-kit/client";
import { useState } from "react";
import { ROUNDS_DEFAULT } from "@/shared/constants.mjs";
import { RoundsStepper } from "./components/RoundsStepper";
import { createRoom } from "./lib/party";

export function CreateRoom() {
  const [rounds, setRounds] = useState(ROUNDS_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    const reply = await createRoom({ totalRounds: rounds });
    if (reply.ok) {
      navigate(`/admin?room=${reply.room}`);
    } else {
      setError(reply.message);
      setBusy(false);
    }
  }

  return (
    <div className="create-room">
      <div className="rounds-row">
        <span className="field-label">
          問題数
        </span>
        <RoundsStepper value={rounds} onChange={setRounds} />
      </div>
      <button className="btn btn-main" onClick={create} disabled={busy}>
        {busy ? "作成中…" : "部屋を作る"}
      </button>
      <p className="error" role="alert">
        {error}
      </p>
    </div>
  );
}
