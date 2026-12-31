import { useState } from "react";
import { rememberedName, type Reply } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { goalOf, Mark, Prize, roundLabel, twistText, twistTitle } from "@/app/components/Rule";
import { useSecondsLeft } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/party";
import { usePicker } from "@/app/lib/usePicker";
import { useSend } from "@/app/lib/useSend";
import { GAME_TITLE, NAME_MAX, TWISTS } from "@/shared/constants.mjs";
import type { Views } from "@/shared/types";

type View = Views["player"];
type Me = NonNullable<View["me"]>;

function JoinForm({ disabled, onSend }: { disabled: boolean; onSend: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="sheet"
      onSubmit={(event) => {
        event.preventDefault();
        void onSend(name);
      }}
    >
      <label>
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !name.trim()}>参加する</button>
    </form>
  );
}

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, phase, round } = view;
  if (!me) {
    return (
      <main className="home">
        <OfflineBar online={online} />
        <header>
          <Mark />
          <h1>{GAME_TITLE}</h1>
        </header>
        <JoinForm disabled={busy || !online} onSend={(name) => send("join", { name })} />
        <p className="error" role="alert">{error}</p>
      </main>
    );
  }
  return (
    <main className="me" data-phase={phase} data-mood={moodOf(view, me)}>
      <OfflineBar online={online} />
      <header className="me-top">
        <b>{me.name}</b>
        {phase !== "lobby" && <span><b className="num">{me.score}</b>点</span>}
      </header>
      {phase === "lobby" && <Lobby />}
      {phase === "intro" && <Intro view={view} />}
      {/* key を回ごとに変えて、前の回の選択を残さない。 */}
      {phase === "pick" && round && <Pick key={round.id} view={view} me={me} online={online} act={act} />}
      {(phase === "reveal" || phase === "result") && <Fate view={view} me={me} />}
      {phase === "final" && <Final view={view} me={me} />}
    </main>
  );
}

function Lobby() {
  return (
    <section className="me-center">
      <h1>参加しました</h1>
      <p className="me-lead">始まるまで、お待ちください。</p>
      <div className="howto">
        <Mark />
        <p>こっそり数を1つ選びます。<b>だれともかぶらない、いちばん小さい数</b>を選んだ人が勝ちです。</p>
      </div>
    </section>
  );
}

function Intro({ view }: { view: View }) {
  const round = view.round!;
  return (
    <section className="me-center notice" data-twist={round.twist}>
      <p>{roundLabel(view)}</p>
      <h1>{twistTitle(round)}</h1>
      <p className="me-lead">{twistText(round)}</p>
      <p><Prize round={round} /></p>
    </section>
  );
}

function Pick({ view, me, online, act }: {
  view: View; me: Me; online: boolean; act: (type: string, payload?: object) => Promise<Reply>;
}) {
  const round = view.round!;
  const max = round.picksPerPlayer;
  const seconds = useSecondsLeft(view);
  const { chosen, sent, error, toggle } = usePicker({ roundId: round.id, max, accepted: me.cards.map((card) => card.number), act });
  const list = [...chosen].sort((a, b) => a - b).join(" と ");
  const message = error || (chosen.length === 0
    ? max === 2 ? "数を2つ選んでください" : "数を1つ選んでください"
    : !sent ? "送っています…" : chosen.length < max ? `${list} で受付ずみ。もう1つ選べます` : `${list} で受付ずみ（変えられます）`);
  return (
    <section className="pick">
      <div className="pick-head">
        <p>
          {round.twist !== "normal" && <strong className="twist">{TWISTS[round.twist].title}</strong>}
          {round.twist === "ban"
            ? `「${round.banned}」は使えない`
            : <><span className="phrase">ひとりだけの、</span><span className="phrase">{goalOf(round)}数</span></>}
        </p>
        <p className="clock" data-hurry={seconds <= 5} role="timer">残り<b className="num">{seconds}</b>秒</p>
      </div>
      <ul className="numbers" data-size={round.limit > 12 ? "l" : round.limit > 6 ? "m" : "s"}>
        {Array.from({ length: round.limit }, (_, i) => i + 1).map((number) => (
          <li key={number}>
            <button
              className="number num"
              aria-pressed={chosen.includes(number)}
              aria-label={number === round.banned ? `${number}（使えません）` : String(number)}
              disabled={!online || number === round.banned}
              onClick={() => toggle(number)}
            >
              {number}
              {number === round.banned && <small>禁止</small>}
            </button>
          </li>
        ))}
      </ul>
      <p className="pick-status" data-sent={sent} data-error={Boolean(error)} role="status">{message}</p>
    </section>
  );
}

/** 画面全体の色を決める。自分の札がめくられるまでは wait。 */
function moodOf({ phase }: View, { cards, gained }: Me) {
  if (phase !== "reveal" && phase !== "result") return "calm";
  if (cards.length === 0) return "out";
  if (gained) return "win";
  if (cards.some((card) => card.state === "alone")) return "alone";
  return cards.every((card) => card.state === "clash") ? "clash" : "wait";
}

/** 開票中の自分の札と、その回の結果。 */
function Fate({ view, me }: { view: View; me: Me }) {
  const round = view.round!;
  const mood = moodOf(view, me);
  const { cards, place, gained } = me;
  const done = view.phase === "result";
  const isVoid = round.outcome?.void ?? false;
  const goal = goalOf(round);

  let title = "まだ、めくられていません";
  let text = "大画面を見ていてください";
  if (isVoid) {
    title = "この回は無効";
    text = "選んだ人が1人以下でした";
  } else if (mood === "out") {
    title = "この回はお休み";
    text = "次の回から選べます";
  } else if (mood === "win") {
    title = place === 1 ? "勝ち！" : "2番目！";
    text = `+${gained}点`;
  } else if (mood === "clash") {
    title = "かぶった！";
    text = done ? "また次の回で" : "ほかの人と同じ数でした";
  } else if (mood === "alone" && done) {
    title = "ひとりだけ！";
    text = `でも、${goal}数ではなかった`;
  } else if (mood === "alone") {
    title = "残ってる！";
    text = place === 1 ? `いま、${goal}数` : place === 2 ? "先をこされて、いま2番目" : "もっと強い数が出ています";
  } else if (cards.some((card) => card.state === "clash")) {
    title = "かぶった！";
    text = "でも、もう1つ残っています";
  }
  return (
    <section className="me-center">
      {/* key を変えて、結果が変わった瞬間だけ動かす。 */}
      <h1 key={title} className="fate-title" role="status">{title}</h1>
      <p className="me-lead">{text}</p>
      {!isVoid && (
        <ul className="fate-cards">
          {cards.map((card) => (
            <li key={card.number} data-state={card.state}>
              <b className="num">{card.number}</b>
              <span>
                {card.state === "hidden" && "まだ"}
                {card.state === "alone" && "ひとりだけ"}
                {card.state === "clash" && `${card.withNames.join("、")}${card.withCount > 2 ? ` ほか${card.withCount - 2}人` : ""}と同じ`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {done && <p>いまの順位は <b className="num">{me.rank}</b>位（{view.playerCount}人中）</p>}
    </section>
  );
}

function Final({ view, me }: { view: View; me: Me }) {
  const top = me.rank === 1 && me.score > 0;
  return (
    <section className="me-center">
      <p className="me-lead">{top ? "優勝おめでとう！" : "総合結果"}</p>
      <h1 className="final-rank"><b className="num">{me.rank}</b>位</h1>
      <p>{view.playerCount}人中・{me.score}点</p>
    </section>
  );
}
