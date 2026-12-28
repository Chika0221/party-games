import { withBase } from "party-kit/client";
import { useState } from "react";
import { ErrorText, OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { NAME_MAX, TOPIC_MAX } from "@/shared/constants.mjs";
import type { Status, Views } from "@/shared/types";

type Player = Views["host"]["players"][number];
type Send = (type: string, payload?: object) => Promise<boolean>;

const STATUS_LABEL: Record<Status, string> = { thinking: "考え中", answered: "回答済", opened: "OPEN" };
const STATUS_COLOR: Record<Status, string> = {
  thinking: "bg-surface",
  answered: "bg-primary-container text-on-primary-container",
  opened: "bg-tertiary-container text-on-tertiary-container",
};
const PANEL = "bg-white p-6 rounded-xl brutal-border brutal-shadow";
const BUTTON = "brutal-border brutal-shadow-sm font-bold rounded-md hover:translate-y-[-2px] transition-transform disabled:opacity-50";

function NameCell({ player, disabled, send }: { player: Player; disabled: boolean; send: Send }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (editing === null) {
    return (
      <div className="flex items-center gap-2">
        <span className="font-bold">{player.name}</span>
        <button
          onClick={() => setEditing(player.name)}
          aria-label={`${player.name}の名前を変える`}
          className="text-xs bg-surface brutal-border px-2 py-1 rounded"
        >
          ✎
        </button>
      </div>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (editing.trim() === player.name || (await send("rename", { playerId: player.id, name: editing }))) setEditing(null);
      }}
    >
      <input
        value={editing}
        onChange={(event) => setEditing(event.target.value)}
        maxLength={NAME_MAX}
        aria-label="新しい名前"
        autoFocus
        className="brutal-border px-2 py-1 w-full text-sm"
      />
      <button disabled={disabled || !editing.trim()} className="bg-primary text-white px-2 py-1 text-sm brutal-border whitespace-nowrap disabled:opacity-50">保存</button>
      <button type="button" onClick={() => setEditing(null)} className="bg-surface px-2 py-1 text-sm brutal-border whitespace-nowrap">やめる</button>
    </form>
  );
}

function PlayerRow({ player, disabled, send }: { player: Player; disabled: boolean; send: Send }) {
  const target = { playerId: player.id };
  return (
    <tr className="border-b border-outline-variant hover:bg-surface/50">
      <td className="p-3 font-anton">{player.number}</td>
      <td className="p-3"><NameCell player={player} disabled={disabled} send={send} /></td>
      <td className="p-3 whitespace-nowrap font-bold text-sm">
        {player.online ? "接続中" : <span className="text-error">切断中</span>}
      </td>
      <td className="p-3">
        <span className={`px-2 py-1 rounded text-sm font-bold brutal-border whitespace-nowrap ${STATUS_COLOR[player.status]}`}>
          {STATUS_LABEL[player.status]}
        </span>
      </td>
      <td className="p-3">
        {player.answer !== null ? (
          <div className="flex items-center justify-between gap-2">
            <span className="flex-1 font-bold break-all">{player.answer}</span>
            <button
              disabled={disabled}
              onClick={() => void send("setCorrect", target)}
              className="text-xs bg-primary text-white brutal-border px-2 py-1 rounded whitespace-nowrap hover:bg-on-background disabled:opacity-50"
            >
              正解にする
            </button>
          </div>
        ) : (
          <span className="text-outline italic">{player.status === "answered" ? "(伏せ状態)" : "-"}</span>
        )}
      </td>
      <td className="p-3 text-right whitespace-nowrap">
        <button
          disabled={disabled}
          onClick={() => {
            if (confirm("このプレイヤーの回答をリセットして考え中に戻しますか？")) void send("resetPlayer", target);
          }}
          className="bg-secondary-container text-on-secondary-container text-sm brutal-border px-3 py-1 rounded hover:translate-y-[-1px] transition-transform mr-2 disabled:opacity-50"
        >
          リセット
        </button>
        <button
          disabled={disabled}
          onClick={() => {
            if (confirm(`${player.name}さんを退出させますか？ 後ろの人の番号が繰り上がります。`)) void send("kick", target);
          }}
          className="bg-error text-white text-sm brutal-border px-3 py-1 rounded hover:bg-red-600 disabled:opacity-50"
        >
          キック
        </button>
      </td>
    </tr>
  );
}

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  const [topicInput, setTopicInput] = useState("");
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { topic, correctAnswer, players } = view;
  const disabled = busy || !online;
  return (
    <main className="min-h-screen bg-surface flex flex-col p-4 md:p-8 gap-8 font-sans">
      <OfflineBar online={online} />
      <header className={`w-full max-w-5xl mx-auto flex flex-wrap gap-4 justify-between items-center ${PANEL}`}>
        <h1 className="text-3xl font-bold font-anton tracking-wide">ADMIN PANEL - ROOM: {code}</h1>
        <a
          href={withBase(`/projector?room=${code}`)}
          target="_blank"
          rel="noreferrer"
          className={`bg-primary-container text-on-primary-container px-4 py-2 ${BUTTON}`}
        >
          大画面を開く
        </a>
      </header>

      {error && <div className="w-full max-w-5xl mx-auto"><ErrorText>{error}</ErrorText></div>}

      <section className="w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className={`${PANEL} flex flex-col gap-6`}>
          <h2 className="text-xl font-bold border-b-2 border-outline pb-2">進行管理 (Controls)</h2>

          <form
            className="flex flex-col gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              if (await send("setTopic", { topic: topicInput })) setTopicInput("");
            }}
          >
            <label htmlFor="topic" className="font-bold">新しいお題（{TOPIC_MAX}文字まで）</label>
            <div className="flex gap-2">
              <input
                id="topic"
                value={topicInput}
                onChange={(event) => setTopicInput(event.target.value)}
                maxLength={TOPIC_MAX}
                autoComplete="off"
                placeholder="お題を入力"
                className="brutal-border px-4 py-2 flex-1 min-w-0 rounded-md"
              />
              <button disabled={disabled || !topicInput.trim()} className={`bg-primary text-on-primary px-4 py-2 ${BUTTON}`}>設定</button>
            </div>
            <p className="text-sm text-on-surface-variant mt-1 break-words">現在のお題: {topic || "未設定"}</p>
          </form>

          <div className="flex gap-4 mt-4">
            <button
              disabled={disabled}
              onClick={() => void send("openAll")}
              className={`flex-1 bg-secondary-container text-on-secondary-container py-3 ${BUTTON}`}
            >
              ALL OPEN (一斉オープン)
            </button>
            <button
              disabled={disabled}
              onClick={() => void send("resetAll")}
              className={`flex-1 bg-error-container text-on-error-container py-3 ${BUTTON}`}
            >
              RESET (回答リセット)
            </button>
          </div>
        </div>

        <div className={`${PANEL} flex flex-col gap-6`}>
          <h2 className="text-xl font-bold border-b-2 border-outline pb-2">正解の決定 (Correct Answer)</h2>
          <div className="bg-primary-container p-4 rounded-md brutal-border">
            <p className="font-bold mb-2">現在の正解:</p>
            <p className="text-2xl font-anton text-on-primary-container break-words">{correctAnswer ?? "未決定"}</p>
          </div>
          {correctAnswer !== null && (
            <button disabled={disabled} onClick={() => void send("clearCorrect")} className={`bg-surface text-on-surface py-2 ${BUTTON}`}>
              正解を取り消す
            </button>
          )}
        </div>
      </section>

      <section className={`w-full max-w-5xl mx-auto ${PANEL}`}>
        <h2 className="text-xl font-bold border-b-2 border-outline pb-4 mb-4">メンバー管理 (Players) - {players.length}人</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface border-b-2 border-outline">
                <th className="p-3 font-bold">No.</th>
                <th className="p-3 font-bold w-1/4">名前</th>
                <th className="p-3 font-bold">接続</th>
                <th className="p-3 font-bold">ステータス</th>
                <th className="p-3 font-bold w-1/3">回答 (オープン時のみ正解に設定可)</th>
                <th className="p-3 font-bold text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => <PlayerRow key={player.id} player={player} disabled={disabled} send={send} />)}
              {players.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-outline font-bold">
                    参加者はいません。大画面のQRコードから参加してもらってください
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
