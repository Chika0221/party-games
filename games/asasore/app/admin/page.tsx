"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { io, Socket } from "socket.io-client";
import type { GameState, Player } from "../types";

function AdminContent() {
  const searchParams = useSearchParams();
  const room = searchParams.get("room") || "default";
  
  const [socket, setSocket] = useState<Socket | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [topicInput, setTopicInput] = useState("");
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  useEffect(() => {
    const newSocket = io({ path: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/socket.io` });
    setSocket(newSocket);

    // Admin acts basically like a projector observing state
    newSocket.emit("join_room", { room_id: room, role: "admin" });

    newSocket.on("room_state", (state) => {
      setGameState(state);
    });

    return () => {
      newSocket.disconnect();
    };
  }, [room]);

  if (!gameState) {
    return <div className="min-h-screen flex items-center justify-center font-sans text-2xl bg-surface">LOADING...</div>;
  }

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

  const handleSetCorrectAnswer = (answer: string) => {
    if (socket) {
      socket.emit("set_correct_answer", { room_id: room, answer });
    }
  };

  const handleKickPlayer = (playerId: string) => {
    if (socket) {
      if (confirm("本当にキックしますか？")) {
        socket.emit("kick_player", { room_id: room, player_id: playerId });
      }
    }
  };

  const handleResetPlayer = (playerId: string) => {
    if (socket) {
      if (confirm("このプレイヤーの回答をリセットして考え中に戻しますか？")) {
        socket.emit("reset_player", { room_id: room, player_id: playerId });
      }
    }
  };

  const startEditingName = (player: Player) => {
    setEditingPlayerId(player.id);
    setEditingName(player.name);
  };

  const saveName = (playerId: string) => {
    if (socket && editingName.trim()) {
      socket.emit("rename_player", { room_id: room, player_id: playerId, new_name: editingName.trim() });
    }
    setEditingPlayerId(null);
  };

  return (
    <main className="min-h-screen bg-surface flex flex-col p-8 gap-8 font-sans">
      <header className="w-full max-w-5xl mx-auto flex justify-between items-center bg-white p-6 rounded-xl brutal-border brutal-shadow">
        <h1 className="text-3xl font-bold font-anton tracking-wide">ADMIN PANEL - ROOM: {room}</h1>
      </header>

      <section className="w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Game Controls */}
        <div className="bg-white p-6 rounded-xl brutal-border brutal-shadow flex flex-col gap-6">
          <h2 className="text-xl font-bold border-b-2 border-outline pb-2">進行管理 (Controls)</h2>
          
          <div className="flex flex-col gap-2">
            <label className="font-bold">新しいお題</label>
            <div className="flex gap-2">
              <input 
                type="text" 
                value={topicInput}
                onChange={e => setTopicInput(e.target.value)}
                placeholder="お題を入力"
                className="brutal-border px-4 py-2 flex-1 rounded-md"
              />
              <button onClick={handleSetTopic} className="bg-primary text-on-primary brutal-border brutal-shadow-sm px-4 py-2 font-bold rounded-md hover:translate-y-[-2px] transition-transform">設定</button>
            </div>
            <div className="text-sm text-outline-variant mt-1">現在のお題: {gameState.current_topic || "未設定"}</div>
          </div>

          <div className="flex gap-4 mt-4">
            <button onClick={handleOpenAll} className="flex-1 bg-secondary-container text-on-secondary-container brutal-border brutal-shadow-sm font-bold py-3 rounded-md hover:translate-y-[-2px] transition-transform">
              ALL OPEN (一斉オープン)
            </button>
            <button onClick={handleReset} className="flex-1 bg-error-container text-on-error-container brutal-border brutal-shadow-sm font-bold py-3 rounded-md hover:translate-y-[-2px] transition-transform">
              RESET (回答リセット)
            </button>
          </div>
        </div>

        {/* Correct Answer Selection */}
        <div className="bg-white p-6 rounded-xl brutal-border brutal-shadow flex flex-col gap-6">
          <h2 className="text-xl font-bold border-b-2 border-outline pb-2">正解の決定 (Correct Answer)</h2>
          
          <div className="bg-primary-container p-4 rounded-md brutal-border">
            <p className="font-bold mb-2">現在の正解:</p>
            <p className="text-2xl font-anton text-on-primary-container">
              {gameState.correct_answer || "未決定"}
            </p>
          </div>

          {gameState.correct_answer && (
            <button 
              onClick={() => handleSetCorrectAnswer("")} 
              className="bg-surface text-on-surface brutal-border brutal-shadow-sm font-bold py-2 rounded-md hover:translate-y-[-2px] transition-transform"
            >
              正解を取り消す
            </button>
          )}
        </div>
      </section>

      {/* Member Management */}
      <section className="w-full max-w-5xl mx-auto bg-white p-6 rounded-xl brutal-border brutal-shadow">
        <h2 className="text-xl font-bold border-b-2 border-outline pb-4 mb-4">メンバー管理 (Players) - {gameState.players?.length || 0}人</h2>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface border-b-2 border-outline">
                <th className="p-3 font-bold">No.</th>
                <th className="p-3 font-bold w-1/4">名前</th>
                <th className="p-3 font-bold">ステータス</th>
                <th className="p-3 font-bold w-1/3">回答 (オープン時のみ正解に設定可)</th>
                <th className="p-3 font-bold text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {gameState.players?.map((player) => (
                <tr key={player.id} className="border-b border-outline-variant hover:bg-surface/50">
                  <td className="p-3 font-anton">{player.player_number}</td>
                  <td className="p-3">
                    {editingPlayerId === player.id ? (
                      <div className="flex gap-2">
                        <input 
                          type="text" 
                          value={editingName} 
                          onChange={(e) => setEditingName(e.target.value)}
                          className="brutal-border px-2 py-1 w-full text-sm"
                        />
                        <button onClick={() => saveName(player.id)} className="bg-primary text-white px-2 py-1 text-sm brutal-border">保存</button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{player.name}</span>
                        <button onClick={() => startEditingName(player)} className="text-xs bg-surface brutal-border px-2 py-1 rounded">✎</button>
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-1 rounded text-sm font-bold brutal-border ${
                      player.status === 'thinking' ? 'bg-surface' :
                      player.status === 'answered' ? 'bg-primary-container text-on-primary-container' :
                      'bg-tertiary-container text-on-tertiary-container'
                    }`}>
                      {player.status === 'thinking' ? '考え中' :
                       player.status === 'answered' ? '回答済' : 'OPEN'}
                    </span>
                  </td>
                  <td className="p-3">
                    {player.status === 'opened' ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate flex-1 font-bold">{player.answer}</span>
                        <button 
                          onClick={() => handleSetCorrectAnswer(player.answer)}
                          className="text-xs bg-primary text-white brutal-border px-2 py-1 rounded whitespace-nowrap hover:bg-on-background"
                        >
                          正解にする
                        </button>
                      </div>
                    ) : (
                      <span className="text-outline-variant italic">
                        {player.status === 'answered' ? '(伏せ状態)' : '-'}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button 
                      onClick={() => handleResetPlayer(player.id)}
                      className="bg-secondary-container text-on-secondary-container text-sm brutal-border px-3 py-1 rounded hover:translate-y-[-1px] transition-transform mr-2"
                    >
                      リセット
                    </button>
                    <button 
                      onClick={() => handleKickPlayer(player.id)}
                      className="bg-error text-white text-sm brutal-border px-3 py-1 rounded hover:bg-red-600"
                    >
                      キック
                    </button>
                  </td>
                </tr>
              ))}
              {(!gameState.players || gameState.players.length === 0) && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-outline-variant font-bold">参加者はいません</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center font-sans text-2xl bg-surface">LOADING...</div>}>
      <AdminContent />
    </Suspense>
  );
}
