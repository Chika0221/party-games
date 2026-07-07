"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { io, Socket } from "socket.io-client";
import clsx from "clsx";

function ProjectorContent() {
  const searchParams = useSearchParams();
  const room = searchParams.get("room") || "default";
  
  const [socket, setSocket] = useState<Socket | null>(null);
  const [gameState, setGameState] = useState<any>(null);
  const [topicInput, setTopicInput] = useState("");

  useEffect(() => {
    const newSocket = io();
    setSocket(newSocket);

    newSocket.emit("join_room", { room_id: room, role: "projector" });

    newSocket.on("room_state", (state) => {
      setGameState(state);
    });

    return () => {
      newSocket.disconnect();
    };
  }, [room]);

  if (!gameState) {
    return <div className="min-h-screen flex items-center justify-center font-anton text-6xl bg-background">LOADING...</div>;
  }

  const topicLetter = gameState.current_topic ? gameState.current_topic.charAt(0) : "?";
  
  const handleSetTopic = () => {
    if (socket && topicInput) {
      socket.emit("set_topic", { room_id: room, topic: topicInput });
      setTopicInput("");
    }
  };

  const handleOpenAll = () => {
    if (socket) {
      socket.emit("open_all", { room_id: room });
    }
  };

  const handleReset = () => {
    if (socket) {
      socket.emit("reset_all", { room_id: room });
    }
  };

  // Fixed grid: maybe display 8-10 slots total
  const slots = Array.from({ length: Math.max(10, gameState.players?.length || 0) }, (_, i) => {
    return gameState.players?.[i] || null;
  });

  return (
    <main className="min-h-screen bg-background flex flex-col items-center p-8 gap-8">
      {/* Header Section */}
      <section className="w-full max-w-7xl flex gap-8 mt-4">
        <div className="w-48 h-48 bg-primary-container brutal-border brutal-shadow flex flex-col items-center justify-center shrink-0 rounded-xl relative z-10">
          <span className="font-space-grotesk font-bold text-sm text-on-background tracking-widest uppercase">STARTING LETTER</span>
          <span className="font-anton text-[7rem] leading-none text-on-background mt-2">{topicLetter}</span>
        </div>

        <div className="flex-1 bg-surface brutal-border brutal-shadow rounded-xl relative overflow-hidden flex flex-col justify-center p-8 z-10">
          <span className="font-space-grotesk font-bold text-secondary text-lg mb-2 tracking-widest">ROUND 01: THE ULTIMATE MAJORITY VOTE</span>
          <h1 className="font-anton text-5xl leading-tight text-on-background whitespace-pre-wrap max-w-4xl">
            {gameState.current_topic || "お題を入力してください"}
          </h1>
          {/* Decorative striped circle */}
          <div className="absolute right-[-40px] top-[-40px] w-64 h-64 rounded-full border-4 border-on-background bg-primary-container opacity-30 -rotate-12 z-[-1]" style={{
            backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(27,27,28,0.2) 10px, rgba(27,27,28,0.2) 20px)"
          }} />
        </div>
      </section>

      {/* Timer Bar (Decorative for now) */}
      <section className="w-full max-w-7xl">
         <div className="w-full h-6 bg-surface brutal-border p-[2px] rounded-sm">
            <div className="h-full bg-error w-full rounded-sm origin-left transition-transform duration-1000" />
         </div>
      </section>

      <section className="w-full max-w-7xl flex justify-between items-end">
        <div className="flex items-end gap-6 text-on-background">
           <span className="font-anton text-9xl leading-[0.8] text-primary drop-shadow-[6px_6px_0px_#1b1b1c]">{gameState.players?.length || 0}</span>
           <span className="font-anton text-6xl leading-none text-on-surface-variant">/ 10</span>
        </div>
        
        {/* Admin Controls */}
        <div className="flex gap-4 items-center">
           <input 
             type="text" 
             value={topicInput}
             onChange={e => setTopicInput(e.target.value)}
             placeholder="新しいお題を入力"
             className="brutal-border px-4 py-3 font-sans text-lg outline-none focus:brutal-shadow-sm rounded-md"
           />
           <button onClick={handleSetTopic} className="bg-primary-container brutal-border brutal-interactive brutal-shadow-sm font-anton text-xl px-6 py-3 rounded-md">SET TOPIC</button>
           <button onClick={handleOpenAll} className="bg-secondary-container text-on-secondary-container brutal-border brutal-interactive brutal-shadow-sm font-anton text-xl px-6 py-3 rounded-md">OPEN ALL</button>
           <button onClick={handleReset} className="bg-tertiary-container text-on-tertiary-container brutal-border brutal-interactive brutal-shadow-sm font-anton text-xl px-6 py-3 rounded-md">RESET</button>
        </div>
      </section>

      {/* Grid of Players */}
      <section className="w-full max-w-7xl grid grid-cols-5 gap-6 pb-20 mt-4">
        {slots.map((player: any, index: number) => {
          if (!player) {
            return (
              <div key={`empty-${index}`} className="bg-surface/50 border-4 border-dashed border-outline-variant flex flex-col items-center justify-center p-4 h-48 rounded-xl opacity-50">
                 <span className="font-anton text-4xl text-outline-variant">No.{index + 1}</span>
              </div>
            );
          }
          return (
            <div key={player.id} className="bg-white brutal-border brutal-shadow flex flex-col items-center justify-between p-4 h-48 relative rounded-xl transition-all duration-300">
              <div className="flex-1 flex items-center justify-center w-full p-2">
                {player.status === 'thinking' && (
                  <span className="font-anton text-3xl text-outline animate-pulse tracking-widest">THINKING</span>
                )}
                {player.status === 'answered' && (
                  <div className="w-full h-full bg-primary-container brutal-border flex items-center justify-center rounded-md transform -rotate-2">
                    <span className="font-anton text-3xl text-on-primary-container">CARD HIDDEN</span>
                  </div>
                )}
                {player.status === 'opened' && (
                  <span className="font-sans font-bold text-3xl text-center break-words leading-tight">{player.answer}</span>
                )}
              </div>
              <div className="w-full border-t-[3px] border-on-background mt-2 pt-2 text-center flex justify-between items-center">
                <span className="font-anton text-lg bg-on-background text-white px-2 py-1 rounded-sm">No.{player.player_number}</span>
                <span className="font-sans font-bold text-lg truncate flex-1 text-right ml-2">{player.name}</span>
              </div>
            </div>
          )
        })}
      </section>
    </main>
  );
}

export default function ProjectorPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center font-anton text-6xl bg-background">LOADING...</div>}>
      <ProjectorContent />
    </Suspense>
  );
}
