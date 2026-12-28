import { navigate, withBase } from "party-kit/client";
import { useState } from "react";
import { AdminPanelBoard } from "../components/admin/AdminPanelBoard";
import { BuzzerManager } from "../components/admin/BuzzerManager";
import { QuestionManager } from "../components/admin/QuestionManager";
import { RoomGate } from "../components/RoomGate";
import { useRoom } from "../lib/party";

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act, closeRoom } = useRoom("host", code);
  // 現在操作中の色
  const [activeColor, setActiveColor] = useState<number>(1);
  // 強制上書きモード（オセロロジックを無視してそのマスだけ変える）
  const [forceMode, setForceMode] = useState<boolean>(false);
  const [notice, setNotice] = useState("");
  const [lastBuzzSeq, setLastBuzzSeq] = useState(0);

  // 早押しが成立したら、操作する色を解答者に合わせる
  const buzzed = view?.buzzed;
  if (buzzed && buzzed.seq !== lastBuzzSeq) {
    setLastBuzzSeq(buzzed.seq);
    setActiveColor(buzzed.color);
  }

  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const send = async (type: string, payload?: object) => {
    const reply = await act(type, payload);
    setNotice(reply.ok ? "" : reply.message);
  };

  const handleClose = async () => {
    if (!confirm("部屋を閉じますか？ 盤面・参加者・登録した素材が消え、元に戻せません。")) return;
    const reply = await closeRoom();
    if (reply.ok) navigate("/");
    else setNotice(reply.message);
  };

  return (
    <div className="min-h-screen bg-stone-200 text-stone-900 p-8">
      <header className="-mx-8 -mt-8 mb-8 px-8 py-4 flex flex-wrap items-center justify-between gap-4 bg-crimson border-b-4 border-gold text-white">
        <h1 className="text-2xl font-bold">司会者コントロールパネル（部屋 {code}）</h1>
        <div className="flex gap-3">
          <a
            href={withBase(`/projector?room=${code}`)}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2 bg-white text-stone-900 font-bold rounded hover:bg-stone-200"
          >
            大画面を開く
          </a>
          <button onClick={handleClose} disabled={!online} className="px-4 py-2 border border-white font-bold rounded hover:bg-black/30 disabled:opacity-40">
            部屋を閉じる
          </button>
        </div>
      </header>

      {(!online || notice) && (
        <p role="alert" className="sticky top-2 z-10 mb-4 p-3 rounded bg-amber-100 border border-amber-400 font-bold text-amber-900">
          {online ? notice : "通信が切れました。再接続しています..."}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="flex flex-col">
          <BuzzerManager
            players={view.players}
            buzzed={view.buzzed}
            activeColor={activeColor}
            setActiveColor={setActiveColor}
            forceMode={forceMode}
            setForceMode={setForceMode}
            send={send}
          />
          <QuestionManager
            code={code}
            currentQuestionText={view.questionText}
            currentAnswerText={view.answerText}
            currentShowAnswer={view.showAnswer}
            currentFormat={view.format}
            media={view.media}
            boards={view.boards}
            assets={view.assets}
            send={send}
          />
        </div>

        <AdminPanelBoard
          board={view.board}
          attackPhase={view.attackPhase}
          attackUsed={view.attackUsed}
          erasedPanels={view.erasedPanels}
          lastPlaced={view.lastPlaced}
          flipping={view.flipping}
          canUndo={view.canUndo}
          activeColor={activeColor}
          forceMode={forceMode}
          send={send}
        />
      </div>
    </div>
  );
}
