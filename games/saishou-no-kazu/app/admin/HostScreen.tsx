import { CountPicker, withBase } from "party-kit/client";
import { OfflineBar, RoomGate } from "@/app/components/RoomGate";
import { Prize, roundLabel, twistText, twistTitle } from "@/app/components/Rule";
import { useSecondsLeft } from "@/app/lib/browser";
import { useRoom } from "@/app/lib/party";
import { useSend } from "@/app/lib/useSend";
import { MIN_PLAYERS, ROUND_PRESETS, ROUNDS_MAX } from "@/shared/constants.mjs";
import type { Views } from "@/shared/types";
import { ConfirmButton } from "./ConfirmButton";

type View = Views["host"];
type Send = (type: string, payload?: object) => Promise<boolean>;

export function HostScreen({ code }: { code: string }) {
  const { status, online, view, act } = useRoom("host", code);
  const { busy, error, send } = useSend(act);
  if (status !== "ready" || !view) return <RoomGate path="/admin" code={code} status={status} />;

  const { phase, players, round } = view;
  const disabled = busy || !online;
  const playing = phase !== "lobby";
  return (
    <main className="host">
      <OfflineBar online={online} />
      <header className="host-top">
        <h1>司会者<small>部屋 <b>{code}</b></small></h1>
        <a className="btn" href={withBase(`/projector?room=${code}`)} target="_blank" rel="noreferrer">大画面を開く</a>
      </header>

      <section className="host-main">
        {phase === "lobby" && <Lobby view={view} disabled={disabled} send={send} />}
        {round && phase !== "final" && (
          <div className="host-rule">
            <p>{roundLabel(view)}　1〜{round.limit}　<Prize round={round} /></p>
            <h2>{twistTitle(round)}</h2>
            <p>{twistText(round)}</p>
          </div>
        )}
        {round && <Step view={view} disabled={disabled} send={send} />}
        <p className="error" role="alert">{error}</p>
      </section>

      <section className="sheet">
        <h2>参加者（{players.length}人）</h2>
        {players.length === 0 && <p>大画面のQRコードから参加してもらってください。</p>}
        <ul className="host-players">
          {players.map((player) => (
            <li key={player.id}>
              <span>
                {player.name}
                {playing && <small>{player.score}点</small>}
                {phase === "pick" && <small>{player.picked ? "選んだ" : "まだ"}</small>}
                {!player.online && <small>切断中</small>}
              </span>
              <ConfirmButton label="外す" confirmLabel="外す" disabled={disabled} onConfirm={() => void send("remove", { playerId: player.id })} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function Lobby({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  const missing = MIN_PLAYERS - view.playerCount;
  return (
    <>
      <h2>{missing > 0 ? `参加者を待っています（あと${missing}人）` : `${view.playerCount}人が参加中`}</h2>
      <p>大画面のQRコードから入ってもらい、そろったら始めます。</p>
      <Rounds view={view} disabled={disabled} send={send} />
      <label className="host-check">
        <input type="checkbox" checked={view.twists} disabled={disabled} onChange={(event) => void send("configure", { twists: event.target.checked })} />
        <span>
          変わった決まりの回を混ぜる
          <small>逆さま、禁止の数、2つ選び。最後の回は得点2倍</small>
        </span>
      </label>
      <button className="btn btn-main btn-big" disabled={disabled || missing > 0} onClick={() => void send("start")}>始める</button>
    </>
  );
}

function Rounds({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  return (
    <CountPicker label="回数" unit="回" value={view.totalRounds} presets={ROUND_PRESETS} min={(view.round?.number ?? 0) + 1} max={ROUNDS_MAX} disabled={disabled} onChange={(totalRounds) => void send("set_rounds", { totalRounds })} />
  );
}

/** いまの場面と、次へ進む主ボタン。 */
function Step({ view, disabled, send }: { view: View; disabled: boolean; send: Send }) {
  const seconds = useSecondsLeft(view);
  const { phase } = view;
  const round = view.round!;
  const roundId = round.id;
  const skip = () => void send("skip", { roundId, phase, opened: round.opened });
  const main = (label: string, onClick: () => void) => (
    <button className="btn btn-main btn-big" disabled={disabled} onClick={onClick}>{label}</button>
  );

  if (phase === "intro") {
    return (
      <>
        <p className="host-lead">決まりを見せています。あと<b className="num">{seconds}</b>秒で始まります。</p>
        {main("すぐ始める", skip)}
      </>
    );
  }
  if (phase === "pick") {
    return (
      <>
        <p className="host-lead">残り<b className="num">{seconds}</b>秒　<b className="num">{round.pickedCount}</b> / {view.playerCount}人が選びました</p>
        {main("いま締め切る", skip)}
      </>
    );
  }
  if (phase === "reveal") {
    return (
      <>
        <p className="host-lead">
          自動でめくっています（<b className="num">{round.opened}</b> / {round.openTotal}枚）
          {round.last && <><br />「{round.last.number}」は{round.last.count === 0 ? "だれもいない" : round.last.count === 1 ? "ひとりだけ" : `${round.last.count}人かぶり`}</>}
        </p>
        {main(round.opened < round.openTotal ? "次をめくる" : "結果へ", skip)}
        {round.opened < round.openTotal && <button className="btn" disabled={disabled} onClick={() => void send("openAll", { roundId })}>最後までめくる</button>}
      </>
    );
  }
  if (phase === "result") {
    const { winner, second, void: isVoid, carry } = round.outcome!;
    return (
      <>
        <p className="host-lead">
          {winner ? <><b>{winner.name}</b> の「{winner.number}」が勝ち（+{winner.points}点）</> : isVoid ? "選んだ人が1人以下なので、無効です" : "勝者なし"}
          {second && <><br />2番目は {second.name} の「{second.number}」（+{second.points}点）</>}
          {carry > 0 && !round.isLast && <><br />次の回へ{carry}点を持ち越します</>}
        </p>
        {round.isLast
          ? main("総合結果を発表する", () => void send("finish"))
          : main("次の回へ", () => void send("next", { roundId }))}
        {!round.isLast && <Rounds view={view} disabled={disabled} send={send} />}
        {!round.isLast && <ConfirmButton label="ここで終わる" confirmLabel="総合結果を出して終わる" disabled={disabled} onConfirm={() => void send("finish")} />}
      </>
    );
  }
  return (
    <>
      <h2>総合結果を発表しました</h2>
      <p>同じ参加者のまま、もう一度始められます。</p>
      {main("もう一度遊ぶ", () => void send("replay"))}
    </>
  );
}
