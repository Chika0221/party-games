import { CountPicker, withBase } from "party-kit/client";
import { useState } from "react";
import { Dab, GroupBadge, WordText } from "@/app/components/Atelier";
import { Picture } from "@/app/components/Picture";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { toTime, useClock } from "@/app/lib/useClock";
import { useSend } from "@/app/lib/useSend";
import { GENRE_MAX, GROUPS, GROUP_SIZES, MIN_PLAYERS, ROUNDS_MAX, ROUND_PRESETS, WORD_MAX, groupSizes } from "@/shared/constants.mjs";
import type { GroupCard, Phase, Views } from "@/shared/types";

type Send = (type: string, payload?: object) => Promise<boolean>;
type View = Views["host"];

const STEPS: [string, Phase[]][] = [
  ["準備", ["lobby"]], ["お題", ["brief"]], ["お絵描き", ["draw"]], ["話し合い", ["talk"]], ["投票", ["vote"]],
  ["逆転", ["guess", "judge"]], ["お披露目", ["show"]], ["結果", ["result", "final"]],
];

type Guide = { title: string; text: string; action: string; label: string; payload?: object };

/** 主ボタンと、次にすることの説明。 */
function guideFor(view: View): Guide {
  const { phase, round, playerCount, groups, totalRounds, roundsMin } = view;
  const voted = round?.voted === round?.total;
  const showIndex = round?.showIndex ?? 0;
  const nextGroup = GROUPS[showIndex + 1];
  const guide: Record<Phase, Guide> = {
    lobby: {
      title: "参加者を集めよう", action: "start", label: "組を分けて、お題を配る",
      text: playerCount < MIN_PLAYERS ? `${MIN_PLAYERS}人から始められます。大画面のQRコードから参加してもらってください。` : "全員がそろったら、始めてください。",
    },
    brief: {
      title: "お題を配りました", action: "draw", label: "お絵描きを始める",
      text: round?.seen === round?.total ? "全員がお題を見ました。席についたら始めてください。" : `${round?.total}人中${round?.seen}人がお題を見ました。席について、お題を見たら始めてください。`,
    },
    draw: {
      title: "お絵描き中です", action: "talk", label: "待たずに話し合いへ進む",
      text: `描いている組: ${groups.filter((g) => g.turn).map((g) => GROUPS[g.index].letter).join("・")}。全部の組が描き終わると、自動で話し合いに進みます。`,
    },
    talk: { title: "話し合い中です", action: "endTalk", label: "話し合いを終えて、投票へ", text: "時間になると、自動で投票に進みます。" },
    vote: {
      title: voted ? "全員が投票しました！" : "投票中です", action: "closeVote", label: "投票を締め切る",
      text: voted ? "締め切ってください。" : `${round?.total}人中${round?.voted}人が投票しました。時間になると、自動で締め切ります。`,
    },
    guess: {
      title: "ニセ画家が逆転に挑戦中です", action: "closeGuess", label: "待たずに締め切る",
      text: `見つけた組: ${groups.filter((g) => g.found && !g.drawn).map((g) => `${GROUPS[g.index].letter}組${g.guessDone ? "（答えました）" : ""}`).join("、")}。全員が答えると、自動で進みます。`,
    },
    judge: { title: "答え合わせをして、お披露目しよう", action: "reveal", label: "お披露目を始める", text: "下の「みんなの絵」で、大画面に出せない絵がないかも確かめてください。" },
    show: {
      title: `${GROUPS[showIndex].letter}組をお披露目中です`, action: "next", payload: { from: showIndex },
      label: showIndex + 1 < groups.length ? `次は${nextGroup?.letter}組を見せる` : "全部の絵を並べる",
      text: "絵が1筆ずつ出て、最後にニセ画家の筆が光ります。感想を聞いてから進みましょう。",
    },
    result: roundsMin === null
      ? { title: "最後の回が終わりました", action: "finish", label: "合計の順位を発表する", text: "絵を見比べたら、合計の順位を発表しましょう。" }
      : { title: "全部の絵を並べました", action: "start", label: `次の回へ（${(round?.number ?? 0) + 1}／${totalRounds}回目）`, text: "絵を見比べたら、次の回へ進みましょう。" },
    final: { title: "合計の順位を発表しました", action: "restart", label: "もう一度遊ぶ", text: "同じ参加者のまま、得点を0に戻して始めます。" },
  };
  return guide[phase];
}

/** 「7人×2組、6人×1組」の形にする。 */
function describeSizes(sizes: number[]) {
  const kinds = [...new Set(sizes)];
  return kinds.map((size) => `${size}人×${sizes.filter((s) => s === size).length}組`).join("、");
}

function Settings({ view, min, disabled, send }: { view: View; min: number; disabled: boolean; send: Send }) {
  const { settings, playerCount } = view;
  const sizes = groupSizes(playerCount, settings.groupSize);
  return (
    <section className="box">
      <h2>設定</h2>
      <CountPicker
        label="回数" unit="回" value={view.totalRounds} presets={ROUND_PRESETS} min={min} max={ROUNDS_MAX} disabled={disabled}
        onChange={(totalRounds) => void send("set_rounds", { totalRounds })}
      />
      <fieldset className="choices">
        <legend>1組の人数の目安</legend>
        {GROUP_SIZES.map((size) => (
          <label key={size}>
            <input type="radio" name="size" checked={settings.groupSize === size} disabled={disabled} onChange={() => void send("configure", { groupSize: size })} />
            <span>{size}人</span>
          </label>
        ))}
      </fieldset>
      <p>{sizes.length ? <>いまの{playerCount}人なら <b>{describeSizes(sizes)}</b>。</> : `${MIN_PLAYERS}人以上で始められます。`}</p>
      {view.phase === "result" && (
        <label className="check">
          <input type="checkbox" checked={settings.shuffle} disabled={disabled} onChange={(event) => void send("configure", { shuffle: event.target.checked })} />
          次の回で組を替える
        </label>
      )}
      <p className="soft">まだ出していないお題は{view.topicsLeft}語です。なくなると、はじめから出し直します。</p>
    </section>
  );
}

function CustomTopic({ disabled, send }: { disabled: boolean; send: Send }) {
  const [genre, setGenre] = useState("");
  const [word, setWord] = useState("");
  return (
    <details className="box">
      <summary>自分でお題を作って始める</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send("start", { custom: { genre, word } });
        }}
      >
        <p>ジャンルはニセ画家にも見えます。絵にかける、形のあるものがおすすめです。</p>
        <div className="pair">
          <label className="font-bold">
            ジャンル（{GENRE_MAX}文字まで）
            <input className="field" value={genre} maxLength={GENRE_MAX} placeholder="例: 動物" autoComplete="off" onChange={(event) => setGenre(event.target.value)} />
          </label>
          <label className="font-bold">
            お題（{WORD_MAX}文字まで）
            <input className="field" value={word} maxLength={WORD_MAX} placeholder="例: しろくま" autoComplete="off" onChange={(event) => setWord(event.target.value)} />
          </label>
        </div>
        <button className="btn" disabled={disabled || !genre.trim() || !word.trim()}>このお題で始める</button>
      </form>
    </details>
  );
}

function Judge({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  const { judgements } = view;
  if (judgements.length === 0) return <p><b>ニセ画家を見つけた組はありません。</b></p>;
  return (
    <ul className="judge">
      {judgements.map((item) => (
        <li key={item.playerId}>
          <span>{GROUPS[item.group].letter}組 {item.name}</span>
          <b>{item.text === null ? "答えなし" : `「${item.text}」`}</b>
          {item.text !== null && <span className={item.correct ? "ok" : ""}>{item.correct ? "○ 正解" : "× はずれ"}</span>}
          {item.text !== null && !item.auto && (
            <button className="btn btn-small" disabled={disabled} onClick={() => void send("judge", { playerId: item.playerId, correct: !item.correct })}>
              {item.correct ? "はずれに戻す" : "正解にする"}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function WorkCard({ group, disabled, send }: { group: GroupCard; disabled: boolean; send: Send }) {
  const { index, turn, strokes, members } = group;
  const now = members.find((m) => m.id === turn?.playerId);
  return (
    <li className={group.hidden ? "work is-hidden" : "work"}>
      <h3><GroupBadge index={index} /><small>{group.drawn ? "引き分け" : `${group.turnsDone}／${group.turnsTotal}筆`}</small></h3>
      <div className="frame"><Picture strokes={strokes ?? []} tags label={`${GROUPS[index].letter}組の絵`} />{group.hidden && <b className="stamp">大画面に出しません</b>}</div>
      {turn && now && (
        <p className="work-turn">
          <span><Dab no={now.no} />{now.name}</span>
          <button className="btn btn-small" disabled={disabled} onClick={() => void send("skip", { group: index, turn: turn.no })}>飛ばす</button>
        </p>
      )}
      <button className="btn btn-small" disabled={disabled} onClick={() => void send("hide", { group: index, hidden: !group.hidden })}>
        {group.hidden ? "大画面に出す" : "大画面に出さない"}
      </button>
      {strokes && strokes.length > 0 && (
        <details>
          <summary>1筆だけ消す</summary>
          <ol>
            {strokes.map((stroke) => (
              <li key={stroke.index}>
                <span>{stroke.index + 1}本目<Dab no={stroke.no} />{members.find((m) => m.no === stroke.no)?.name ?? "（退出）"}</span>
                <button className="btn btn-small" disabled={disabled} onClick={() => void send("erase", { group: index, index: stroke.index, erased: !stroke.erased })}>
                  {stroke.erased ? "もどす" : "消す"}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </li>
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
                phase === "brief" && player.seen && "✓ 見た",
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

  const { phase, round, roundsMin } = view;
  const disabled = busy || !online;
  const guide = guideFor(view);
  const starting = guide.action === "start";
  const playing = !["lobby", "show", "result", "final"].includes(phase);
  return (
    <main className="host">
      <OfflineBar online={online} />
      <header className="host-head">
        <h1>司会者<small>部屋 {code}</small></h1>
        <a className="btn btn-small" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>
      <p className="warning">👀 この画面には<b>絵とお題が見える</b>ので、司会者は参加しないでください。大画面にも映さないでください。</p>
      <ol className="steps">
        {STEPS.map(([label, phases]) => <li key={label} aria-current={phases.includes(phase) ? "step" : undefined}>{label}</li>)}
      </ol>

      <section className="box now">
        <div className="now-title">
          <h2>{guide.title}</h2>
          {clock && <time className={clock.leftMs <= 10_000 ? "is-short" : ""}>{toTime(clock.leftMs)}</time>}
        </div>
        {round?.word && phase !== "final" && <p className="caption"><small>ジャンル</small><b>{round.genre}</b><small>お題</small><b><WordText word={round.word} /></b></p>}
        <p>{guide.text}</p>
        {phase === "judge" && <Judge view={view} disabled={disabled} send={send} />}
        <button className="btn btn-main btn-big" disabled={disabled || (starting && view.playerCount < MIN_PLAYERS)} onClick={() => void send(guide.action, guide.payload)}>
          {guide.label}
        </button>
        <p className="error" role="alert">{error}</p>
        <div className="sub-actions">
          {phase === "talk" && <button className="btn" disabled={disabled} onClick={() => void send("extend")}>30秒のばす</button>}
          {phase === "show" && (round?.showIndex ?? 0) + 1 < view.groups.length && <button className="btn" disabled={disabled} onClick={() => void send("showAll")}>残りを飛ばして、全部並べる</button>}
          {phase === "result" && starting && <button className="btn" disabled={disabled} onClick={() => void send("finish")}>ここで終えて、合計を発表する</button>}
          {playing && (
            <button
              className="btn btn-quiet" disabled={disabled}
              onClick={() => {
                if (window.confirm("この回をやめて、準備に戻りますか？ 絵は消えます。得点は変わりません。")) void send("cancel");
              }}
            >
              この回をやめる
            </button>
          )}
        </div>
      </section>

      {round && phase !== "brief" && phase !== "final" && (
        <section className="box">
          <h2>みんなの絵</h2>
          <p className="soft">お披露目まで、大画面には出ません。よくない絵は、いまのうちに隠せます。</p>
          <ul className="works">{view.groups.map((group) => <WorkCard key={group.index} group={group} disabled={disabled} send={send} />)}</ul>
        </section>
      )}
      {roundsMin !== null && <Settings view={view} min={roundsMin} disabled={disabled} send={send} />}
      {starting && <CustomTopic key={round?.id} disabled={disabled || view.playerCount < MIN_PLAYERS} send={send} />}
      <Players view={view} disabled={disabled} send={send} />
    </main>
  );
}
