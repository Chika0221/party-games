"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createRoom } from "./lib/party";

export function CreateRoom() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    const reply = await createRoom();
    if (reply.ok) {
      router.push(`/admin?room=${reply.room}`);
    } else {
      setError(reply.message);
      setBusy(false);
    }
  }

  return (
    <>
      <button className="btn btn-main" onClick={create} disabled={busy}>{busy ? "作成中…" : "部屋を作る"}</button>
      <p className="error" role="alert">{error}</p>
    </>
  );
}
