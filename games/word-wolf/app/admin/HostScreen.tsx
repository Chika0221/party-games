import { withBase } from "party-kit/client";
import { useState } from "react";
import { WordText } from "@/app/components/Night";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { toTime, useClock } from "@/app/lib/useClock";
import { useSend } from "@/app/lib/useSend";
import { GROUPS, GROUP_SIZES, MIN_PLAYERS, ONE_GROUP_MAX, TALK_MINUTES, WORD_MAX, groupSizes } from "@/shared/constants.mjs";
import type { Phase, Views } from "@/shared/types";

type Send = (type: string, payload?: object) => Promise<boolean>;
type View = Views["host"];

const STEPS: [string, Phase[]][] = [
  ["準備", ["lobby"]], ["言葉", ["words"]], ["話し合い", ["talk"]], ["投票", ["vote"]],
  ["逆転", ["guess", "judge"]], ["結果", ["result", "final"]],
];

/** 主ボタンと、次にすることの説明。 */
function guideFor(view: View): { title: string; text: string; action: string; label: string } {
  const { phase, round, playerCount, groups } = view;
  const done = round?.voted === round?.total;
  const guide = {
    lobby: {
      title: "参加者を集めよう", action: "start", label: "組を分けて、言葉を配る",
      text: playerCount < MIN_PLAYERS ? `${MIN_PLAYERS}人から始められます。大画面のQRコードから参加してもらってください。` : "全員がそろったら、始めてください。",
    },
    words: {
      title: "言葉を配りました", action: "talk", label: "話し合いを始める",
      text: round?.seen === round?.total ? "全員が言葉を見ました。席についたら始めてください。" : `${round?.total}人中${round?.seen}人が言葉を見ました。席について、言葉を見たら始めてください。`,
    },
    talk: { title: "話し合い中です", action: "endTalk", label: "話し合いを終えて、投票へ", text: "時間になると、自動で投票に進みます。" },
    vote: {
      title: done ? "全員が投票しました！" : "投票中です", action: "closeVote", label: "投票を締め切る",
      text: done ? "締め切ってください。" : `${round?.total}人中${round?.voted}人が投票しました。時間になると、自動で締め切ります。`,
    },
    guess: {
      title: "ウルフが逆転に挑戦中です", action: "closeGuess", label: "待たずに締め切る",
      text: `ウルフを見つけた組: ${groups.filter((g) => g.found && !g.drawn).map((g) => `${GROUPS[g.index].letter}組${g.guessDone ? "（答えました）" : ""}`).join("、")}。全員が答えると、自動で進みます。`,
    },
    judge: { title: "答え合わせをして、発表しよう", action: "reveal", label: "結果を発表する", text: "ここからは言葉が見えます。発表まで、声に出さないでください。" },
    result: { title: "結果を発表しました", action: "start", label: "次の回へ", text: "感想を聞いたら、次の回へ進みましょう。" },
    final: { title: "合計の順位を発表しました", action: "restart", label: "もう一度遊ぶ", text: "同じ参加者のまま、得点を0に戻して始めます。" },
  };
  return guide[phase];
}

function Choices<T extends number>({ legend, name, value, options, disabled, onPick }: {
  legend: string; name: string; value: T; options: { value: T; label: string; off?: boolean }[]; disabled: boolean; onPick: (value: T) => void;
}) {
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} checked={value === option.value} disabled={disabled || option.off} onChange={() => onPick(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** 「5人×3組、4人×1組」の形にする。 */
function describeSizes(sizes: number[]) {
  const kinds = [...new Set(sizes)];
  return kinds.map((size) => `${size}人×${sizes.filter((s) => s === size).length}組`).join("、");
}

function Settings({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  const { settings, playerCount } = view;
  const sizes = groupSizes(playerCount, settings.groupSize);
  return (
    <section className="box">
      <h2>設定</h2>
      <Choices
        legend="1組の人数の目安" name="size" value={settings.groupSize} disabled={disabled}
        options={GROUP_SIZES.map((size) => ({ value: size, label: size ? `${size}人` : `分けない（${ONE_GROUP_MAX}人まで）`, off: !size && playerCount > ONE_GROUP_MAX }))}
        onPick={(groupSize) => void send("configure", { groupSize })}
      />
      <p>{sizes.length ? <>いまの{playerCount}人なら <b>{describeSizes(sizes)}</b>。7人以上の組は、ウルフが2人になります。</> : `${MIN_PLAYERS}人以上で組を分けます。`}</p>
      <Choices
        legend="話し合いの時間" name="minutes" value={settings.talkMinutes} disabled={disabled}
        options={TALK_MINUTES.map((minutes) => ({ value: minutes, label: `${minutes}分` }))}
        onPick={(talkMinutes) => void send("configure", { talkMinutes })}
      />
      {view.phase === "result" && (
        <label className="check">
          <input type="checkbox" checked={settings.shuffle} disabled={disabled} onChange={(event) => void send("configure", { shuffle: event.target.checked })} />
          次の回で組を替える
        </label>
      )}
      <p className="soft">まだ出していないお題は{view.topicsLeft}組です。なくなると、はじめから出し直します。</p>
    </section>
  );
}

function CustomWords({ disabled, send }: { disabled: boolean; send: Send }) {
  const [words, setWords] = useState(["", ""]);
  return (
    <details className="box">
      <summary>自分で言葉を作って始める</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send("start", { custom: words });
        }}
      >
        <p>どちらがウルフの言葉になるかは、くじ引きです。<b>言葉を知っているので、この回は司会者は参加できません。</b></p>
        <div className="pair">
          {words.map((word, i) => (
            <label key={i} className="font-bold">
              言葉{i + 1}（{WORD_MAX}文字まで）
              <input
                className="field" value={word} maxLength={WORD_MAX} autoComplete="off"
                onChange={(event) => setWords(words.map((old, j) => (j === i ? event.target.value : old)))}
              />
            </label>
          ))}
        </div>
        <button className="btn" disabled={disabled || words.some((word) => !word.trim())}>この2つの言葉で始める</button>
      </form>
    </details>
  );
}

function Judge({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  const { judgements, round } = view;
  if (!round?.words) return null;
  return (
    <section className="judge">
      <dl className="word-pair">
        <div><dt>市民の言葉</dt><dd><WordText word={round.words.citizen} /></dd></div>
        <div><dt>ウルフの言葉</dt><dd><WordText word={round.words.wolf} /></dd></div>
      </dl>
      {judgements.length === 0 && <p>ウルフを見つけた組はありません。このまま発表してください。</p>}
      <ul>
        {judgements.map((item) => (
          <li key={item.playerId}>
            <span>{GROUPS[item.group].letter}組 {item.name}</span>
            <b>{item.text === null ? "答えなし" : `「${item.text}」`}</b>
            {item.text !== null && (
              <>
                <span className={item.correct ? "ok" : ""}>{item.correct ? "○ 正解" : "× はずれ"}</span>
                {!item.auto && (
                  <button className="btn btn-small" disabled={disabled} onClick={() => void send("judge", { playerId: item.playerId, correct: !item.correct })}>
                    {item.correct ? "はずれに戻す" : "正解にする"}
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Players({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  const { phase, players } = view;
  const list = phase === "lobby" ? players : [...players].sort((a, b) => (a.group ?? 99) - (b.group ?? 99));
  return (
    <section className="box">
      <h2>参加者（{players.length}人）</h2>
      <ul className="players">
        {list.map((player) => (
          <li key={player.id}>
            <span className="player-group">{player.group === null ? "" : GROUPS[player.group].letter}</span>
            <span className="player-name">{player.name}</span>
            <span className="soft">
              {[
                !player.online && "切断中",
                phase !== "lobby" && phase !== "final" && player.group === null && "次の回から",
                phase === "words" && player.seen && "✓ 見た",
                phase === "vote" && player.voted && "✓ 投票ずみ",
                (phase === "result" || phase === "final") && `${player.score}点`,
              ].filter(Boolean).join("・")}
            </span>
            <button
              className="btn btn-small" disabled={disabled}
              onClick={() => {
                if (window.confirm(`${player.name}さんを外しますか？ 得点も消えます。`)) void send("remove", { playerId: player.id });
              }}
            >
              外す
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  const clock = useClock(view?.clock ?? null);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { phase } = view;
  const disabled = busy || !online;
  const guide = guideFor(view);
  const waiting = phase === "lobby" || phase === "result";
  return (
    <main className="host">
      <OfflineBar online={online} />
      <header className="host-head">
        <h1>司会者<small>部屋 {code}</small></h1>
        <nav>
          <a className="btn btn-small" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
          <a className="btn btn-small" href={withBase(`/player?room=${code}`)} target="_blank" rel="noreferrer">自分も参加する</a>
        </nav>
      </header>
      <ol className="steps">
        {STEPS.map(([label, phases]) => <li key={label} aria-current={phases.includes(phase) ? "step" : undefined}>{label}</li>)}
      </ol>

      <section className="box now">
        <div className="now-title">
          <h2>{guide.title}</h2>
          {clock && <time className={clock.leftMs <= 10_000 ? "is-short" : ""}>{toTime(clock.leftMs)}</time>}
        </div>
        <p>{guide.text}</p>
        {phase === "judge" && <Judge view={view} disabled={disabled} send={send} />}
        <button className="btn btn-main btn-big" disabled={disabled || (waiting && view.playerCount < MIN_PLAYERS)} onClick={() => void send(guide.action)}>
          {guide.label}
        </button>
        <p className="error" role="alert">{error}</p>
        <div className="sub-actions">
          {phase === "talk" && <button className="btn" disabled={disabled} onClick={() => void send("extend")}>1分のばす</button>}
          {phase === "result" && <button className="btn" disabled={disabled} onClick={() => void send("finish")}>合計の順位を発表する</button>}
          {!waiting && phase !== "final" && (
            <button
              className="btn btn-quiet" disabled={disabled}
              onClick={() => {
                if (window.confirm("この回をやめて、準備に戻りますか？ 得点は変わりません。")) void send("cancel");
              }}
            >
              この回をやめる
            </button>
          )}
        </div>
      </section>

      {waiting && <Settings view={view} disabled={disabled} send={send} />}
      {waiting && <CustomWords key={view.round?.id} disabled={disabled || view.playerCount < MIN_PLAYERS} send={send} />}
      <Players view={view} disabled={disabled} send={send} />
    </main>
  );
}
