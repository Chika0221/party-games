import { useState } from "react";
import { rememberedName, rememberName, type Reply } from "party-kit/client";
import { Check, Logo, Maru } from "@/app/components/Marks";
import { PLACES } from "@/app/components/places";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { useRoom } from "@/app/lib/party";
import { GENERATIONS, MAX_PLAYERS_PER_DEVICE, NAME_MAX } from "@/shared/constants.mjs";
import type { Me, PlayerView } from "@/shared/types";
import { AnswerForm } from "./AnswerForm";

type Act = (type: string, payload: object) => Promise<Reply>;

export function PlayerScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("player", code);
  const [adding, setAdding] = useState(false);
  if (!code || status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const first = view.me.length === 0;
  return (
    <main className="phone" data-phase={view.phase}>
      <OfflineBar online={online} />
      {first || adding ? (
        <JoinForm first={first} act={act} onClose={() => setAdding(false)} />
      ) : view.phase === "answering" ? (
        // 問題が変わったら、途中の入力をすべて捨てる。
        <Answering key={view.round!.id} view={view} act={act} onAdd={() => setAdding(true)} />
      ) : (
        <Waiting view={view} onAdd={() => setAdding(true)} />
      )}
    </main>
  );
}

function JoinForm({ first, act, onClose }: { first: boolean; act: Act; onClose: () => void }) {
  const [name, setName] = useState(() => first ? rememberedName(NAME_MAX) : "");
  const [generation, setGeneration] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const reply = await act("join", { name, generation });
    setBusy(false);
    // 1台で何人も参加できるので、最初の1人の名前だけを次のゲームに引き継ぐ。
    if (reply.ok && first) rememberName(name);
    if (reply.ok) onClose();
    else setError(reply.message);
  }

  return (
    <form className="join" onSubmit={submit}>
      <Logo />
      <h1>
        {first ? "参加登録" : "参加者を追加"}
      </h1>
      <label>
        <span className="field-label">
          ニックネーム（{NAME_MAX}文字まで）
        </span>
        <input
          className="field"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={NAME_MAX * 2}
          autoComplete="off"
          enterKeyHint="done"
        />
      </label>
      <fieldset>
        <legend className="field-label">
          世代
        </legend>
        <div className="choices">
          {GENERATIONS.map(({ id, label }) => (
            <label key={id} className="choice">
              <input
                type="radio"
                name="generation"
                value={id}
                checked={generation === id}
                onChange={() => setGeneration(id)}
              />
              <span>
                <Check />
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="error" role="alert">
        {error}
      </p>
      <button className="btn btn-main btn-big" disabled={busy || !name.trim() || !generation}>
        参加する
      </button>
      {!first && (
        <button type="button" className="btn btn-line" onClick={onClose}>
          やめる
        </button>
      )}
    </form>
  );
}

function RoundHead({ view }: { view: PlayerView }) {
  const round = view.round!;
  return (
    <div className="phone-head">
      <span>
        第{round.number}問
      </span>
      {round.isFinal && (
        <strong className="final-flag">
          最終問題 得点2倍
        </strong>
      )}
    </div>
  );
}

function Answering({ view, act, onAdd }: { view: PlayerView; act: Act; onAdd: () => void }) {
  /** 今この端末を持っている人。共有の端末では、本人が押すまで null。 */
  const [holderId, setHolderId] = useState<string | null>(null);
  /** 回答を変えたい人。 */
  const [changingId, setChangingId] = useState<string | null>(null);
  const shared = view.me.length > 1;
  const next = view.me.find((me) => me.id === changingId) ?? view.me.find((me) => !me.answered);

  if (!next) {
    return (
      <section className="done">
        <RoundHead view={view} />
        <h1>
          <Check /> 回答を受け付けました
        </h1>
        <p>
          現在 {view.round!.answeredCount} / {view.playerCount}人が回答
        </p>
        <ul className="done-list">
          {view.me.map((me) => (
            <li key={me.id}>
              <span className="tag-name">{me.name}</span>
              <button className="btn btn-line" onClick={() => setChangingId(me.id)}>
                回答を変更
              </button>
            </li>
          ))}
        </ul>
        <AddButton view={view} onAdd={onAdd} />
      </section>
    );
  }

  if (shared && holderId !== next.id) {
    return (
      <section className="handoff">
        <RoundHead view={view} />
        <p>
          <strong>{next.name}</strong>さんに
          <br />
          渡してください
        </p>
        <button className="btn btn-main btn-big" onClick={() => setHolderId(next.id)}>
          自分です
        </button>
        {changingId && (
          <button className="btn btn-line" onClick={() => setChangingId(null)}>
            変更をやめる
          </button>
        )}
      </section>
    );
  }

  return (
    <AnswerForm
      key={next.id}
      head={<RoundHead view={view} />}
      name={shared ? next.name : null}
      topicText={view.round!.topicText}
      max={view.playerCount}
      onCancel={changingId ? () => { setChangingId(null); setHolderId(null); } : null}
      onSubmit={async (yes, guess) => {
        const reply = await act("answer", { playerId: next.id, roundId: view.round!.id, yes, guess });
        if (reply.ok) {
          setChangingId(null);
          setHolderId(null);
        }
        return reply.ok ? "" : reply.message;
      }}
    />
  );
}

function AddButton({ view, onAdd }: { view: PlayerView; onAdd: () => void }) {
  if (view.me.length >= MAX_PLAYERS_PER_DEVICE) return null;
  return (
    <button className="btn btn-line add" onClick={onAdd}>
      この端末で参加者を追加
    </button>
  );
}

const WAITING: Record<Exclude<PlayerView["phase"], "answering">, string> = {
  lobby: "参加しました",
  closed: "締め切りました",
  reveal_count: "大画面で発表中",
  reveal_winners: "結果",
  reveal_generations: "結果",
  ranking: "現在の順位",
  final_third: "大画面で発表中",
  final_second: "大画面で発表中",
  finished: "最終結果",
};

/** もう次の問題がないので、参加者の追加を勧めない。 */
const FINAL = new Set<PlayerView["phase"]>(["final_third", "final_second", "finished"]);

function Waiting({ view, onAdd }: { view: PlayerView; onAdd: () => void }) {
  if (view.phase === "answering") return null;
  const title = WAITING[view.phase];
  return (
    <section className="waiting">
      {view.round && <RoundHead view={view} />}
      <h1>
        {title}
      </h1>
      {view.yesCount !== null && view.phase !== "ranking" && (
        <p className="phone-answer">
          <Maru />
          YESは
          <b>{view.yesCount}</b>
          人
        </p>
      )}
      <ul className="me-list">
        {view.me.map((me) => (
          <MeRow key={me.id} me={me} isFinal={view.round?.isFinal ?? false} />
        ))}
      </ul>
      {!FINAL.has(view.phase) && <AddButton view={view} onAdd={onAdd} />}
    </section>
  );
}

const lateText = (isFinal: boolean) => (isFinal ? "この問題には参加していません" : "次の問題から参加できます");

function guessText({ ownGuess }: Me, isFinal: boolean): string {
  if (!ownGuess) return "";
  if (ownGuess.status === "late") return lateText(isFinal);
  if (ownGuess.status === "missed") return "この問題は未回答です";
  return `あなたの予想 ${ownGuess.guess!}人`;
}

function resultText({ result }: Me, isFinal: boolean): string {
  if (!result) return "";
  if (result.status === "late") return lateText(isFinal);
  if (result.status === "missed") return "未回答 0点";
  const place = PLACES.find(({ id }) => id === result.place)?.label;
  return `予想 ${result.guess!}人${place ? `・${place}` : ""}`;
}

function MeRow({ me, isFinal }: { me: Me; isFinal: boolean }) {
  return (
    <li data-hit={me.result?.place ?? undefined}>
      <div className="me-main">
        <span className="tag-name">{me.name}</span>
        <span className="me-score">
          {me.rank !== null && (
            <b>
              {me.rank}位
            </b>
          )}
          {me.score !== null && `${me.score}点`}
        </span>
      </div>
      {me.ownGuess && <p className="me-guess">{guessText(me, isFinal)}</p>}
      {me.result && (
        <div className="me-result">
          <span>
            {resultText(me, isFinal)}
          </span>
          {me.result.points > 0 && (
            <b>
              +{me.result.points}点
            </b>
          )}
        </div>
      )}
    </li>
  );
}

