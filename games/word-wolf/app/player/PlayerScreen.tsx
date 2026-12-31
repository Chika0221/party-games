import { useEffect, useEffectEvent, useRef, useState } from "react";
import { rememberedName } from "party-kit/client";
import { GroupBadge, Notice, OutcomeLabel, WordText } from "@/app/components/Night";
import { Prompt } from "@/app/components/Prompt";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { toTime, useClock } from "@/app/lib/useClock";
import { useSend } from "@/app/lib/useSend";
import { GAME_TITLE, GROUPS, GUESS_MAX, NAME_MAX } from "@/shared/constants.mjs";
import type { Clock, GroupCard, Views } from "@/shared/types";
import { HoldWord } from "./HoldWord";

type Send = (type: string, payload?: object) => Promise<boolean>;
type View = Views["player"];
type Me = NonNullable<View["me"]>;
type Round = NonNullable<View["round"]>;

function JoinForm({ disabled, send }: { disabled: boolean; send: Send }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  return (
    <form
      className="box"
      onSubmit={(event) => {
        event.preventDefault();
        void send("join", { name });
      }}
    >
      <label className="font-bold">
        ニックネーム（{NAME_MAX}文字まで）
        <input className="field" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !name.trim()}>参加する</button>
    </form>
  );
}

function Vote({ me, group, round, disabled, send }: { me: Me; group: GroupCard; round: Round; disabled: boolean; send: Send }) {
  const picked = group.members.find((m) => m.id === me.vote);
  return (
    <section className="grid gap-2">
      <h1>ウルフは、だれ？</h1>
      <p role="status">{picked ? <><b className="ok">✓ {picked.name}さんに投票しました。</b>締め切りまで変えられます。</> : "1人だけ言葉が違う人を選んでください。"}</p>
      <ul className="candidates">
        {group.members.filter((m) => m.id !== me.id).map((member) => (
          <li key={member.id}>
            <button
              className="btn candidate"
              aria-pressed={member.id === me.vote}
              disabled={disabled}
              onClick={() => void send("vote", { roundId: round.id, targetId: member.id })}
            >
              <span aria-hidden="true">{member.id === me.vote ? "✓" : "○"}</span>
              {member.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Guess({ me, round, clock, disabled, send }: { me: Me; round: Round; clock: Clock | null; disabled: boolean; send: Send }) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);

  // 書きかけのまま時間切れになったら、その言葉で答える。
  const sendRest = useEffectEvent(() => {
    const rest = field.current?.value.trim();
    if (rest) void send("guess", { roundId: round.id, text: rest });
  });
  useEffect(() => {
    if (!clock) return;
    const timer = setTimeout(() => sendRest(), Math.max(0, clock.leftMs - 1200));
    return () => clearTimeout(timer);
  }, [clock]);

  if (me.guess !== null) {
    return <Notice title={`「${me.guess}」で答えました`}><p>当たったかどうかは、大画面で発表します。</p></Notice>;
  }
  return (
    <form
      className="box wolf-box"
      onSubmit={(event) => {
        event.preventDefault();
        void send("guess", { roundId: round.id, text });
      }}
    >
      <h1>あなたがウルフでした！</h1>
      {me.word && <p>あなたの言葉は「<b>{me.word.text}</b>」。<br />市民の言葉を当てれば逆転です。</p>}
      <label className="font-bold">
        市民の言葉は？
        <input ref={field} className="field" value={text} maxLength={GUESS_MAX} autoComplete="off" onChange={(event) => setText(event.target.value)} />
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || !text.trim()}>この言葉で答える（1回だけ）</button>
    </form>
  );
}

function Result({ me, group, round }: { me: Me; group: GroupCard; round: Round }) {
  const { result } = group;
  const mine = result?.members.find((m) => m.id === me.id);
  if (!result || !mine || !round.words) return null;
  return (
    <section className="box result-card">
      <OutcomeLabel outcome={result.outcome} />
      <h1>あなたは{mine.wolf ? "ウルフ 🐺" : "市民"}でした</h1>
      <p className="big-points"><b>+{mine.points}点</b><span>合計 {me.score}点（{me.rank}位）</span></p>
      <dl className="word-pair">
        <div><dt>市民の言葉</dt><dd><WordText word={round.words.citizen} max={9} /></dd></div>
        <div><dt>ウルフの言葉</dt><dd><WordText word={round.words.wolf} max={9} /></dd></div>
      </dl>
      {result.guesses.map((guess) => (
        <p key={guess.name}>{guess.name}さんの逆転の答え「{guess.text}」… {guess.correct ? "正解" : "はずれ"}</p>
      ))}
      <ul className="vote-list">
        {result.members.map((member) => (
          <li key={member.id}>
            <b>{member.wolf && "🐺 "}{member.name}{member.wolf && "（ウルフ）"}</b>
            <span>{member.votedFor ? `→ ${member.votedFor}に投票` : "投票なし"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Playing({ view, me, group, round, disabled, send, clock }: {
  view: View; me: Me; group: GroupCard; round: Round; disabled: boolean; send: Send; clock: Clock | null;
}) {
  const { phase } = view;
  if (phase === "result") return <Result me={me} group={group} round={round} />;
  if (group.drawn) return <Notice title="この組は引き分けです"><p>人が減ったので、この回はおしまいです。次の回をお待ちください。</p></Notice>;
  if (phase === "vote") return <Vote me={me} group={group} round={round} disabled={disabled} send={send} />;
  if (phase === "guess" && me.canGuess) return <Guess me={me} round={round} clock={view.clock} disabled={disabled} send={send} />;
  if (phase === "guess" && group.found) {
    return <Notice title="ウルフを見つけた！"><p>正体は、結果発表で分かります。</p><p>ウルフが逆転に挑戦中です。<b>自分の言葉を、声に出さないでください。</b></p></Notice>;
  }
  if (phase === "guess") return <Notice title="結果発表を待っています"><p>ほかの組が逆転に挑戦中です。<b>自分の言葉を、声に出さないでください。</b></p></Notice>;
  if (phase === "judge") return <Notice title="まもなく結果発表"><p>大画面をごらんください。</p></Notice>;
  // 言葉の確認と、話し合い。
  return (
    <>
      {phase === "words" ? (
        <section className="my-group">
          <GroupBadge index={group.index} />
          <p><b>{GROUPS[group.index].letter}組（{GROUPS[group.index].animal}）</b>{group.members.filter((m) => m.id !== me.id).map((m) => m.name).join("、")}</p>
        </section>
      ) : clock && <Prompt round={round} elapsedMs={clock.elapsedMs} />}
      {me.word && (
        <HoldWord
          word={me.word}
          onSeen={() => {
            if (!me.seen) void send("seen", { roundId: round.id });
          }}
        />
      )}
      <p className="hint">
        この組のウルフは{group.wolfCount}人。自分がウルフかどうかは、だれにも分かりません。
        <b>言葉そのものは言わないで、話してください。</b>
      </p>
    </>
  );
}

const LABELS = { words: "言葉をたしかめよう", talk: "話し合い", vote: "投票", guess: "逆転チャンス", judge: "結果発表の前", result: "結果" } as Record<string, string>;

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const { busy, error, send } = useSend(act);
  const clock = useClock(view?.clock ?? null);
  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const { me, phase, round, group } = view;
  const disabled = busy || !online;
  return (
    <main className="phone">
      <OfflineBar online={online} />
      {me ? (
        <header className="phone-head">
          <b>{me.name}</b>
          <span>{LABELS[phase]}</span>
          {clock && <time className={clock.leftMs <= 10_000 ? "is-short" : ""}>{toTime(clock.leftMs)}</time>}
        </header>
      ) : (
        <>
          <Notice title={GAME_TITLE}><p>1人だけ違う言葉を持つ「ウルフ」を、会話で見つけます。自分がウルフかもしれません。</p></Notice>
          <JoinForm disabled={disabled} send={send} />
        </>
      )}
      <p className="error" role="alert">{error}</p>
      {me && phase === "lobby" && (
        <Notice title="参加しました"><p>組が決まるまで、お待ちください。</p>{me.score > 0 && <p>いまの得点は{me.score}点です。</p>}</Notice>
      )}
      {me && phase === "final" && (
        <Notice title={`${me.rank}位でした`}><p className="big-points"><b>{me.score}点</b></p><p>おつかれさまでした。大画面で順位を発表しています。</p></Notice>
      )}
      {me && round && phase !== "final" && !group && (
        <Notice title="次の回から参加できます"><p>この回が終わるまで、近くの組の話を聞いてみてください。</p></Notice>
      )}
      {me && round && phase !== "final" && group && (
        // key を回ごとに変えて、前の回の入力を残さない。
        <Playing key={round.id} view={view} me={me} group={group} round={round} disabled={disabled} send={send} clock={clock} />
      )}
    </main>
  );
}
