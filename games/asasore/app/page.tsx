"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const [roomId, setRoomId] = useState("default");
  const [name, setName] = useState("");
  const router = useRouter();

  return (
    <main className="flex-1 flex flex-col items-center justify-center p-4 bg-background">
      <div className="bg-surface brutal-border brutal-shadow p-8 max-w-md w-full flex flex-col gap-8 rounded-xl">
        <h1 className="font-anton text-5xl text-center text-primary">朝からそれ正解</h1>
        
        <div className="flex flex-col gap-6">
          <label className="flex flex-col gap-2 font-space-grotesk font-bold text-on-surface-variant text-sm tracking-widest">
            ROOM ID
            <input 
              type="text" 
              value={roomId} 
              onChange={e => setRoomId(e.target.value)} 
              className="brutal-border p-4 font-sans text-xl outline-none focus:brutal-shadow-sm bg-white rounded-md" 
            />
          </label>

          <label className="flex flex-col gap-2 font-space-grotesk font-bold text-on-surface-variant text-sm tracking-widest">
            YOUR NAME
            <input 
              type="text" 
              value={name} 
              onChange={e => setName(e.target.value)} 
              className="brutal-border p-4 font-sans text-xl outline-none focus:brutal-shadow-sm bg-white rounded-md" 
              placeholder="プレイヤー名"
            />
          </label>
        </div>

        <div className="flex flex-col gap-4 mt-2">
          <button 
            onClick={() => router.push(`/player?room=${roomId}&name=${name}`)}
            disabled={!name}
            className="bg-primary-container brutal-border brutal-shadow brutal-interactive text-on-primary-container font-anton text-2xl py-5 rounded-md disabled:opacity-50 disabled:pointer-events-none"
          >
            JOIN AS PLAYER
          </button>

          <button 
            onClick={() => router.push(`/projector?room=${roomId}`)}
            className="bg-secondary-container brutal-border brutal-shadow brutal-interactive text-on-secondary-container font-anton text-2xl py-5 rounded-md"
          >
            OPEN PROJECTOR
          </button>
        </div>
      </div>
    </main>
  );
}
