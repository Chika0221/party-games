import { useState } from "react";
import { rememberedName } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { TeamMark } from "@/app/components/TeamMark";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { GAME_TITLE, NAME_MAX, TEAM_NAMES } from "@/shared/constants.mjs";
import type { Views } from "@/shared/types";
import { PullPad } from "./PullPad";

type View = Views["player"];
type Me = NonNullable<View["me"]>;

function JoinForm({ disabled, onSend }: { disabled: boolean; onSend: (name: string) => void }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="box grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSend(name);
      }}
    >
      <h1 className="text-3xl">{GAME_TITLE}</h1>
      <label className="font-bold">
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main" disabled={disabled || !name.trim()}>参加する</button>
      <p>赤組か白組に、自動で分かれます。</p>
    </form>
  );
}

function HowTo() {
  return (
    <ol className="howto">
      <li><b>連打</b>大きなボタンをたたいて引く</li>
      <li><b>オーエス！</b>掛け声の瞬間は力が3倍</li>
      <li><b>ふんばれ！</b>押したままで、相手の力を減らす</li>
    </ol>
  );
}

function Headline({ view, me }: { view: View; me: Me }) {
  const { phase, result, champion } = view;
  if (phase === "result" && result) {
    const won = result.winner === me.team;
    return (
      <>
        <h1>{result.winner === null ? "引き分け！" : won ? "勝った！" : "負けた…"}</h1>
        <p>{result.winner === null ? "同じ1本をもう一度やります" : `この1本は${TEAM_NAMES[result.winner]}の勝ち`}</p>
        <dl className="mine">
          <div><dt>あなたの連打</dt><dd>{me.taps}回</dd></div>
          <div><dt>合図ぴったり</dt><dd>{me.beat}回</dd></div>
        </dl>
        <p>大画面をごらんください</p>
      </>
    );
  }
  if (phase === "final" && champion) {
    return (
      <>
        <h1>{champion === me.team ? "優勝！" : "よくがんばった！"}</h1>
        <p>優勝は{TEAM_NAMES[champion]}です</p>
      </>
    );
  }
  return (
    <>
      <h1>あなたは{TEAM_NAMES[me.team]}</h1>
      <p>{phase === "ready" ? "まもなく、この1本をやり直します" : "参加しました。始まるまでお待ちください"}</p>
      <HowTo />
    </>
  );
}

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, leg } = view;
  if (me && leg) {
    return (
      <>
        <OfflineBar online={online} />
        <PullPad key={leg.id} leg={leg} team={me.team} act={act} />
      </>
    );
  }
  return (
    <main className="mx-auto grid max-w-md gap-4 p-4 pt-10">
      <OfflineBar online={online} />
      {me ? (
        <section className="card" data-team={me.team}>
          <p className="font-bold">{me.name}</p>
          <TeamMark team={me.team} />
          <Headline view={view} me={me} />
        </section>
      ) : (
        <JoinForm disabled={busy || !online} onSend={(name) => void send("join", { name })} />
      )}
      <p className="error" role="alert">{error}</p>
    </main>
  );
}
