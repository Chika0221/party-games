import { CheckCircle2, ChevronRight, Send, Smartphone, User } from "lucide-react";
import { useState } from "react";
import { rememberedName } from "party-kit/client";
import { ErrorText, OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { ANSWER_MAX, GAME_TITLE, NAME_MAX } from "@/shared/constants.mjs";
import type { Views } from "@/shared/types";
import { useFaceDown } from "./useFaceDown";

type SendState = { disabled: boolean; error: string; send: (type: string, payload?: object) => Promise<boolean> };

function JoinForm({ code, disabled, error, send }: SendState & { code: string }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <main className="flex-1 flex flex-col items-center justify-center p-4">
      <form
        className="bg-surface brutal-border brutal-shadow p-8 max-w-md w-full flex flex-col gap-6 rounded-xl"
        onSubmit={(event) => {
          event.preventDefault();
          void send("join", { name });
        }}
      >
        <h1 className="font-anton text-4xl text-center text-primary">{GAME_TITLE}</h1>
        <p className="text-center font-bold">部屋 {code}</p>
        <label className="flex flex-col gap-2 font-bold text-on-surface-variant">
          名前（{NAME_MAX}文字まで）
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={NAME_MAX}
            autoComplete="off"
            className="brutal-border p-4 text-xl outline-none focus:brutal-shadow-sm bg-white rounded-md w-full"
          />
        </label>
        <button
          disabled={disabled || !name.trim()}
          className="bg-primary-container brutal-border brutal-shadow brutal-interactive text-on-primary-container font-bold text-2xl py-4 rounded-md disabled:opacity-50 disabled:pointer-events-none"
        >
          参加する
        </button>
        <ErrorText>{error}</ErrorText>
      </form>
    </main>
  );
}

function AnswerCard({ topic, roundId, me, disabled, error, send }: SendState & {
  topic: string; roundId: number; me: NonNullable<Views["player"]["me"]>;
}) {
  // お題が変わったら、前のお題の入力を使わない。部品ごと作り直すと、センサーの許可まで取り直しになる。
  const [draft, setDraft] = useState({ roundId, text: "" });
  const text = draft.roundId === roundId ? draft.text : "";
  const submit = () => {
    if (me.status === "thinking" && text.trim() && !disabled) void send("answer", { roundId, text });
  };
  const { isFaceDown, asked, ask } = useFaceDown(submit);

  return (
    <>
      {/* 伏せている間は真っ黒にして、カードを隠しつつ電池を節約する */}
      {isFaceDown && <div className="fixed inset-0 bg-black z-50" />}

      {!asked && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40 flex items-center justify-center p-6 flex-col gap-6">
          <div className="bg-surface p-8 rounded-md brutal-border brutal-shadow flex flex-col items-center max-w-sm text-center">
            <Smartphone className="w-16 h-16 mb-4 text-on-surface" />
            <h2 className="font-sans font-bold text-xl mb-2">デバイスの傾きセンサー</h2>
            <p className="font-sans text-sm text-on-surface-variant mb-6">
              スマホを伏せた時に回答を送って画面を隠すために、センサーのアクセス許可が必要です。許可しなくても、ボタンで遊べます。
            </p>
            <button
              onClick={ask}
              className="w-full h-14 bg-primary-container brutal-border brutal-shadow-sm brutal-interactive flex items-center justify-center rounded-md"
            >
              <span className="font-sans font-bold text-lg text-on-primary-container">次へ</span>
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 flex flex-col bg-background p-5 gap-6 pb-44">
        <p className="flex items-center gap-2 pt-4 font-bold min-w-0">
          <span className="font-anton bg-on-background text-white px-2 py-1 rounded-sm">No.{me.number}</span>
          <span className="truncate">{me.name}</span>
        </p>
        <header className="flex justify-between items-end">
          <div className="flex flex-col">
            <span className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-tighter mb-2">CURRENT THEME LETTER</span>
            <div className="w-24 h-24 bg-primary-container brutal-border brutal-shadow-sm flex items-center justify-center rounded-md">
              <span className="font-anton text-5xl text-on-primary-container">{[...topic][0] ?? "?"}</span>
            </div>
          </div>

          <div className="flex flex-col items-end">
            <span className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-tighter mb-2">STATUS</span>
            <div className="bg-surface brutal-border brutal-shadow-sm px-4 py-2 flex items-center gap-2 rounded-md">
              {me.status === "thinking" && <span className="w-4 h-4 rounded-full bg-secondary-container" />}
              {me.status === "answered" && <CheckCircle2 className="w-5 h-5 text-primary" />}
              {me.status === "opened" && <CheckCircle2 className="w-5 h-5 text-secondary-container" />}
              <span className="font-space-grotesk font-bold text-on-background">
                {me.status === "thinking" ? "THINKING" : me.status === "answered" ? "HIDDEN" : "OPENED"}
              </span>
            </div>
          </div>
        </header>

        <section className="bg-surface brutal-border brutal-shadow p-4 flex flex-col gap-1 rounded-md relative overflow-hidden">
          <span className="font-space-grotesk font-bold text-secondary text-sm">CURRENT QUESTION</span>
          <h1 className="font-sans text-2xl font-medium leading-tight break-words">{topic || "お題を待っています..."}</h1>
          <div className="absolute right-[-20px] top-4 opacity-10">
            <User className="w-24 h-24 text-on-background" />
          </div>
        </section>

        <section className="flex flex-col gap-2 mt-4 flex-1">
          <label htmlFor="answer" className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-widest">YOUR ANSWER</label>
          {me.status === "thinking" ? (
            <textarea
              id="answer"
              value={text}
              onChange={(event) => setDraft({ roundId, text: event.target.value })}
              maxLength={ANSWER_MAX}
              className="w-full flex-1 min-h-[200px] bg-white brutal-border brutal-shadow p-6 font-anton text-3xl outline-none resize-none rounded-md focus:brutal-shadow-sm transition-shadow"
              placeholder="TYPE HERE..."
            />
          ) : (
            <output id="answer" className="w-full flex-1 min-h-[200px] bg-white brutal-border brutal-shadow p-6 flex items-center justify-center rounded-md">
              <span className="font-anton text-4xl text-center break-all">{me.answer}</span>
            </output>
          )}
        </section>

        <div className="fixed bottom-0 left-0 right-0 p-5 bg-background border-t-4 border-on-background z-10 flex flex-col gap-2 pb-8">
          <ErrorText>{error}</ErrorText>
          {me.status === "thinking" ? (
            <button
              onClick={submit}
              disabled={disabled || !text.trim()}
              className="w-full h-20 bg-primary-container brutal-border brutal-shadow brutal-interactive flex items-center justify-center gap-4 rounded-md disabled:opacity-50 disabled:pointer-events-none"
            >
              <span className="font-sans font-bold text-2xl text-on-primary-container">SUBMIT</span>
              <Send className="w-6 h-6" />
            </button>
          ) : me.status === "answered" ? (
            <button
              onClick={() => void send("open")}
              disabled={disabled}
              className="w-full h-20 bg-secondary-container brutal-border brutal-shadow brutal-interactive flex items-center justify-center gap-4 rounded-md disabled:opacity-50"
            >
              <span className="font-sans font-bold text-2xl text-on-secondary-container">OPEN</span>
              <ChevronRight className="w-8 h-8 text-on-secondary-container" />
            </button>
          ) : (
            <button disabled className="w-full h-20 bg-surface-variant brutal-border brutal-shadow flex items-center justify-center gap-4 rounded-md opacity-70">
              <span className="font-sans font-bold text-2xl text-on-surface-variant">OPENED</span>
            </button>
          )}
          {me.status === "answered" && (
            <span className="text-center font-space-grotesk font-bold text-on-surface-variant text-sm opacity-60">
              TAP TO SHOW YOUR ANSWER TO THE ROOM
            </span>
          )}
        </div>
      </main>
    </>
  );
}

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { topic, roundId, me } = view;
  const sendState = { disabled: busy || !online, error, send };
  return (
    <>
      <OfflineBar online={online} />
      {me
        ? <AnswerCard topic={topic} roundId={roundId} me={me} {...sendState} />
        : <JoinForm code={code} {...sendState} />}
    </>
  );
}
