import { useState } from "react";
import { rememberedName } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { ANSWER_MAX, GAME_TITLE, NAME_MAX } from "@/shared/constants.mjs";

type Send = (type: string, payload?: object) => Promise<boolean>;

function TextForm({ label, button, max, initial = "", disabled, onSend }: {
  label: string; button: string; max: number; initial?: string; disabled: boolean; onSend: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(initial);
  return (
    <form
      className="box grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void onSend(text);
      }}
    >
      <label className="font-bold">
        {label}（{max}文字まで）
        <input className="field" value={text} maxLength={max} autoComplete="off" onChange={(event) => setText(event.target.value)} />
      </label>
      <button className="btn btn-main" disabled={disabled || !text.trim()}>{button}</button>
    </form>
  );
}

function Round({ round, answer, disabled, send }: {
  round: { id: number; topic: string }; answer: string | null; disabled: boolean; send: Send;
}) {
  return (
    <>
      <h1 className="text-2xl">{round.topic}</h1>
      {answer !== null && <p role="status">「{answer}」で受け付けました。発表まで変更できます。</p>}
      <TextForm
        label="回答"
        button={answer === null ? "回答する" : "回答を変える"}
        max={ANSWER_MAX}
        disabled={disabled}
        onSend={(text) => send("answer", { roundId: round.id, text })}
      />
    </>
  );
}

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, phase, round } = view;
  const disabled = busy || !online;
  return (
    <main className="mx-auto grid max-w-md gap-4 p-4 pt-10">
      <OfflineBar online={online} />
      {me && <p className="font-bold">{me.name}</p>}
      {!me && (
        <>
          <h1 className="text-3xl">{GAME_TITLE}</h1>
          <TextForm label="ニックネーム" button="参加する" max={NAME_MAX} initial={rememberedName(NAME_MAX)} disabled={disabled} onSend={(name) => send("join", { name })} />
        </>
      )}
      {me && phase === "lobby" && <p className="box">参加しました。お題が出るまでお待ちください。</p>}
      {/* key を回ごとに変えて、前の回の入力を残さない。 */}
      {me && phase === "answering" && round && (
        <Round key={round.id} round={round} answer={me.answer} disabled={disabled} send={send} />
      )}
      {me && phase === "reveal" && <p className="box">発表中です。大画面をごらんください。</p>}
      <p className="error" role="alert">{error}</p>
    </main>
  );
}
