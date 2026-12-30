import { withBase } from "party-kit/client";
import { authorLabel, joinNames } from "@/app/components/names";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Timer } from "@/app/components/Timer";
import { useRoom } from "@/app/lib/party";
import { useSend, type Send } from "@/app/lib/useSend";
import { MIN_PLAYERS, OPTIONS_MIN, PICK_MAX, ROUND_CHOICES } from "@/shared/constants.mjs";
import type { GroupStatus, Views } from "@/shared/types";
import { ConfirmButton } from "./ConfirmButton";
import { WordPicker } from "./WordPicker";

type HostView = Views["host"];
type PartProps = { view: HostView; disabled: boolean; send: Send };

/** いまの見出し、案内、主なボタン。 */
function guide({ phase, round, playerCount, completedLabel }: HostView & { completedLabel: string }) {
  switch (phase) {
    case "lobby":
      return {
        title: "参加者を待っています",
        text: playerCount < MIN_PLAYERS ? `あと${MIN_PLAYERS - playerCount}人で始められます` : "そろったら始めてください。途中からでも参加できます",
        button: "この言葉で始める",
      };
    case "writing":
      return { title: "うその意味を書いてもらっています", text: `${playerCount}人中${round!.doneCount}人が書きました`, button: "書くのをしめきる" };
    case "check":
      return { title: "うその確認", text: "大画面に出したくないものを「外す」にしてください", button: "この内容で投票へ" };
    case "voting":
      return { title: "投票を受け付けています", text: `${playerCount}人中${round!.doneCount}人が投票しました`, button: "投票をしめきる" };
    case "reveal": {
      const rest = round!.options!.length - round!.revealed;
      if (rest === 0) return { title: "本物が分かりました", text: "豆知識も読み上げてください", button: completedLabel };
      return {
        title: "答え合わせ",
        text: rest === 1 ? "残りは本物だけです" : `票の少ないうそから順に出ます。うそは残り${rest - 1}つ`,
        button: rest === 1 ? "本物をめくる" : "次をめくる",
      };
    }
    case "best":
      return { title: "ボツの名作", text: "選択肢に入らなかったうそを、大画面に出しています", button: completedLabel };
    case "scores":
      return { title: "ここまでの順位", text: "次の言葉を決めて、始めてください", button: "この言葉で次の回へ" };
    case "final":
      return { title: "総合結果", text: "同じ参加者のまま、もう一度遊べます", button: "もう一度遊ぶ" };
  }
}

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { phase, round, step } = view;
  const disabled = busy || !online;
  const { title, text, button } = guide({ ...view, completedLabel: round?.isFinal ? "総合結果へ" : "順位へ" });
  const action = phase === "final" ? "replay" : phase === "lobby" || phase === "scores" ? "start" : "next";
  const blocked = (phase === "lobby" && view.playerCount < MIN_PLAYERS) || (phase === "scores" && view.playerCount === 0);
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4">
      <OfflineBar online={online} />
      <header className="host-head">
        <h1>司会者 <span>部屋 {code}</span></h1>
        <a className="btn" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>

      <section className="box grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl">{title}</h2>
          {round && phase !== "scores" && phase !== "final" && (
            <p className="font-bold">第{round.number}回 / {view.totalRounds}{round.isFinal && "（得点2倍）"}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>{text}</p>
          <Timer msLeft={round?.msLeft ?? null} />
        </div>
        {phase === "lobby" && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="回数">
            <span className="font-bold">回数</span>
            {ROUND_CHOICES.map((count) => (
              <button key={count} className="btn" aria-pressed={view.totalRounds === count} disabled={disabled} onClick={() => void send("set_rounds", { totalRounds: count })}>
                {count}回
              </button>
            ))}
          </div>
        )}
        <button className="btn btn-main btn-big host-next" disabled={disabled || blocked} onClick={() => void send(action, { step })}>{button}</button>
        <p className="error" role="alert">{error}</p>

        {view.next && <WordPicker next={view.next} disabled={disabled} send={send} />}
        {view.meaning && round && (
          <div className="entry">
            <p className="entry-word">{round.word}<small>{round.yomi}</small></p>
            <p><strong>本物の意味</strong> {view.meaning}</p>
            {round.note && <p><strong>豆知識</strong> {round.note}</p>}
          </div>
        )}
        {view.groups && <Groups view={view} disabled={disabled} send={send} />}
        {view.ranking && (
          <p className="entry">{view.ranking.slice(0, 5).map(({ rank, name, score }) => `${rank}位 ${name} ${score}点`).join(" / ")}</p>
        )}
        {phase === "reveal" && <Revealed view={view} />}
        <div className="flex flex-wrap gap-2">
          {view.bestCount > 0 && (
            <button className="btn" disabled={disabled} onClick={() => void send("show_best")}>ボツの名作を出す（{view.bestCount}つ）</button>
          )}
          {(phase === "writing" || phase === "check") && (
            <ConfirmButton key={step} label="この言葉をやめる" confirmLabel="やめて、別の言葉にする" disabled={disabled} onConfirm={() => void send("skip_word")} />
          )}
          {phase === "scores" && (
            <ConfirmButton key={step} label="ここで終わりにする" confirmLabel="総合結果を発表する" disabled={disabled} onConfirm={() => void send("finish")} />
          )}
        </div>
      </section>

      <Players view={view} disabled={disabled} send={send} />
    </main>
  );
}

const STATUSES: { id: GroupStatus; label: string }[] = [
  { id: "ok", label: "使う" },
  { id: "out", label: "外す" },
  { id: "same", label: "本物と同じ" },
];

/** 集まったうそ。だれが書いたかは、司会者にも出さない。 */
function Groups({ view, disabled, send }: PartProps) {
  const groups = view.groups!;
  const usable = groups.filter(({ status }) => status === "ok").length;
  return (
    <div className="grid gap-2">
      <p>
        使えるうそは<b>{usable}つ</b>。
        {usable > PICK_MAX && `この中から${PICK_MAX}つを自動で選びます。選ばれた回数が少ない人が先です。`}
        {usable < OPTIONS_MIN - 1 && `足りない${OPTIONS_MIN - 1 - usable}つは「辞典編集部のうそ」で足します。`}
      </p>
      <p className="text-soft">意味が本物とほとんど同じなら「本物と同じ」に。選択肢には出さず、書いた人に3点が入ります。</p>
      <ul className="groups">
        {groups.map((group) => (
          <li key={group.id} className="group" data-status={group.status}>
            <p>{group.text}{group.count > 1 && <small>（{group.count}人が同じ文）</small>}</p>
            <div role="group" aria-label={`「${group.text}」の扱い`}>
              {STATUSES.map(({ id, label }) => (
                <button key={id} className="btn" aria-pressed={group.status === id} disabled={disabled} onClick={() => void send("mark", { groupId: group.id, status: id })}>
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 大画面に出ている内容を、司会者が読み上げられるように手元にも出す。 */
function Revealed({ view }: { view: HostView }) {
  const option = view.round!.options!.find(({ id }) => id === view.round!.latest);
  if (!option?.result) return null;
  const { result } = option;
  const real = result.kind === "real";
  return (
    <div className="entry">
      <p><strong>{option.id}</strong> {option.text}</p>
      <p>{real ? "これが本物！" : `${authorLabel(result)}のうそ！`}</p>
      <p>{real ? "見抜いた人" : "だまされた人"}: {joinNames(result.voters, 10) || "なし"}</p>
    </div>
  );
}

function Players({ view, disabled, send }: PartProps) {
  const { phase } = view;
  const doneLabel = phase === "writing" ? "書いた" : "投票した";
  return (
    <section className="box">
      <h2 className="text-xl">参加者（{view.playerCount}人）</h2>
      {view.playerCount === 0 && <p>大画面のQRコードから参加してもらってください。</p>}
      <ul className="host-players">
        {view.players.map((player) => (
          <li key={player.id}>
            <span>
              {player.name}
              {player.score !== null && <b> {player.score}点</b>}
              {!player.online && <small>（切断中）</small>}
              {player.done && <small>（{doneLabel}）</small>}
            </span>
            <ConfirmButton label="外す" confirmLabel="本当に外す" disabled={disabled} onConfirm={() => void send("remove", { playerId: player.id })} />
          </li>
        ))}
      </ul>
    </section>
  );
}
