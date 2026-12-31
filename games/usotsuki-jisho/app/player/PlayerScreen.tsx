import { useState } from "react";
import { rememberedName } from "party-kit/client";
import { authorLabel } from "@/app/components/names";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Timer } from "@/app/components/Timer";
import { useRoom } from "@/app/lib/party";
import { useSend, type Send } from "@/app/lib/useSend";
import { FAKE_MAX, GAME_TITLE, NAME_MAX } from "@/shared/constants.mjs";
import type { Views } from "@/shared/types";

type PlayerView = Views["player"];
type Me = NonNullable<PlayerView["me"]>;
type Round = NonNullable<PlayerView["round"]>;
type PartProps = { round: Round; me: Me; disabled: boolean; send: Send };

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, round } = view;
  const disabled = busy || !online;
  return (
    <main className="mx-auto grid max-w-md gap-3 p-3">
      <OfflineBar online={online} />
      <header className="player-head">
        <p>{me?.name ?? GAME_TITLE}</p>
        <Timer msLeft={me && round ? round.msLeft : null} />
      </header>
      {me ? <Scene view={view} me={me} disabled={disabled} send={send} /> : <Join disabled={disabled} send={send} />}
      <p className="error" role="alert">{error}</p>
    </main>
  );
}

function Join({ disabled, send }: { disabled: boolean; send: Send }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form className="box grid gap-3" onSubmit={(event) => { event.preventDefault(); void send("join", { name }); }}>
      <h1 className="text-2xl">参加する</h1>
      <label className="font-bold">
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !name.trim()}>参加する</button>
    </form>
  );
}

function Scene({ view, me, disabled, send }: { view: PlayerView; me: Me; disabled: boolean; send: Send }) {
  const { phase, round } = view;
  // 途中参加で、まだ何もしていない人にも、次に何が起きるかを伝える。
  switch (phase) {
    case "lobby":
      return (
        <Notice title="参加しました">
          <p>聞いたことのない言葉が出ます。</p>
          <p>もっともらしい<b>うその意味</b>を書いて、みんなをだましましょう。本物を見抜いても点が入ります。</p>
        </Notice>
      );
    case "writing":
      // key を回ごとに変えて、前の回の入力を残さない。
      return <Write key={round!.id} round={round!} me={me} disabled={disabled} send={send} />;
    case "check":
      return (
        <Notice title="しめきりました">
          <Mine me={me} />
          <p>司会者が確認しています。まもなく投票です。</p>
        </Notice>
      );
    case "voting":
      return <Vote round={round!} me={me} disabled={disabled} send={send} />;
    case "reveal":
    case "best":
      return <Reveal round={round!} me={me} />;
    case "scores":
      return (
        <Notice title={`いま${me.rank}位`}>
          <p className="big-score"><b>{me.score}</b>点</p>
          {me.gain && <Gain gain={me.gain} />}
          <p>次の言葉を待っています。</p>
        </Notice>
      );
    case "final":
      return (
        <div className="final-wait">
          <Notice title="総合結果">
            <p className="big-score"><b>{me.rank}</b>位 <b>{me.score}</b>点</p>
            <p>{me.rank === 1 ? "あなたが、いちばんのうそつき名人！" : "おつかれさまでした！"}</p>
          </Notice>
        </div>
      );
  }
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="box grid gap-2" role="status">
      <h1 className="text-2xl">{title}</h1>
      {children}
    </section>
  );
}

const Mine = ({ me }: { me: Me }) => (me.text ? <p className="mine"><small>あなたのうそ</small>{me.text}</p> : <p>今回は、うそを書いていません。</p>);

function Headword({ round }: { round: Round }) {
  return <h1 className="headword">{round.word}<small>{round.yomi}</small></h1>;
}

function Write({ round, me, disabled, send }: PartProps) {
  const [text, setText] = useState(me.text ?? "");
  const saved = me.text !== null;
  return (
    <form
      className="box grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send("write", { roundId: round.id, text });
      }}
    >
      <Headword round={round} />
      <label className="font-bold">
        この言葉の、うその意味（{FAKE_MAX}文字まで）
        <textarea className="field" rows={3} value={text} maxLength={FAKE_MAX} onChange={(event) => setText(event.target.value)} />
      </label>
      <p className="text-soft">例: 「祭りの前の日に、道具をみがくこと。」<br />「〜のこと。」で終わると、本物らしくなります。</p>
      <button className="btn btn-main btn-big" disabled={disabled || !text.trim() || text.trim() === me.text}>
        {saved ? "書き直す" : "このうそを出す"}
      </button>
      {saved && <p className="accepted" role="status">受け付けました「{me.text}」<br />しめきりまで書き直せます。</p>}
    </form>
  );
}

function Vote({ round, me, disabled, send }: PartProps) {
  return (
    <section className="grid gap-2">
      <Headword round={round} />
      <p className="font-bold" role="status">
        {me.vote ? `${me.vote}に投票しました。しめきりまで変えられます。` : "本物の意味だと思うものを1つ選んでください"}
      </p>
      <ul className="grid gap-2">
        {round.options!.map(({ id, text }) => (
          <li key={id}>
            <button
              className="choice"
              aria-pressed={me.vote === id}
              disabled={disabled || me.own === id}
              onClick={() => void send("vote", { roundId: round.id, optionId: id })}
            >
              <b>{id}</b>
              <span>{text}</span>
              {me.own === id && <small>自分のうそ</small>}
              {me.vote === id && <small>投票ずみ</small>}
            </button>
          </li>
        ))}
      </ul>
      {me.text && !me.own && <p className="text-soft">あなたのうそは、今回の選択肢には入りませんでした。</p>}
    </section>
  );
}

function Reveal({ round, me }: { round: Round; me: Me }) {
  const find = (id: string | null) => round.options!.find((option) => option.id === id);
  const voted = find(me.vote);
  const own = find(me.own);
  const real = round.options!.find(({ result }) => result?.kind === "real");
  return (
    <section className="box grid gap-3" role="status">
      <Headword round={round} />
      {real ? <p className="mine"><small>本物の意味</small>{real.id} {real.text}</p> : <p>大画面を見てください。うそから順にめくります。</p>}
      {voted ? (
        <p>
          あなたの投票は<b>{voted.id}</b>。
          {voted.result?.kind === "real" && <strong>見抜きました！</strong>}
          {voted.result && voted.result.kind !== "real" && <strong>{authorLabel(voted.result, 1)}のうそでした…</strong>}
        </p>
      ) : (
        <p>今回は投票していません。</p>
      )}
      {own?.result && (
        <p>{own.result.voters.length ? <>あなたのうそに<b>{own.result.voters.length}人</b>がだまされました！</> : "あなたのうそには、だれもだまされませんでした。"}</p>
      )}
      {me.gain && <Gain gain={me.gain} />}
    </section>
  );
}

function Gain({ gain }: { gain: NonNullable<Me["gain"]> }) {
  const rows = [
    ["本物を見抜いた", gain.hit],
    ["だました", gain.fooled],
    ["本物と同じ意味を書いた", gain.same],
  ] as const;
  return (
    <div className="gain">
      <p>この回 <b>＋{gain.total}</b>点</p>
      {rows.filter(([, points]) => points > 0).map(([label, points]) => <p key={label}><small>{label} ＋{points}</small></p>)}
    </div>
  );
}
