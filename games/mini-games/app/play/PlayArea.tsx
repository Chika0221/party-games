import type { Reply } from "party-kit/client";
import { useEffect, useEffectEvent, useState, type CSSProperties } from "react";
import { Mark } from "@/app/components/Mark";
import { screenOf, textOf } from "@/app/events";
import { now, useLeft } from "@/app/lib/clock";
import { loadProgress, saveProgress } from "@/app/lib/progress";
import type { AnyRecord, EventInfo, EventId, Me, Problems } from "@/shared/types";

const RETRY_MS = 1000;

/**
 * 競技中のスマホ。種目の画面に問題を渡し、終わったら記録を1回だけ送る。
 * 通信が切れているときは、つながるまで送り直す。
 */
export function PlayArea({ code, roundId, event, problem, leftMs, online, me, act }: {
  code: string; roundId: number; event: EventInfo; problem: Problems[EventId] | null; leftMs: number;
  online: boolean; me: Me; act: (type: string, payload?: object) => Promise<Reply>;
}) {
  const [saved] = useState(() => loadProgress(code, roundId));
  const [finished, setFinished] = useState(saved.finished ?? null);
  const [firstProblem] = useState(problem);
  const [endAt] = useState(() => now() + leftMs);
  const [refused, setRefused] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { Play, hideClock } = screenOf(event.id);

  const sending = finished !== null && !me.done && refused === "";
  const send = useEffectEvent(() => act("submit", { roundId, record: finished!.record }));
  useEffect(() => {
    if (!sending || !online) return;
    send().then((reply) => {
      if (reply.ok || reply.code === "already_sent") return;
      if (reply.code === "offline") setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
      else setRefused(reply.message);
    });
  }, [sending, online, attempt]);

  if (me.done || finished) {
    return (
      <section className="phone-card done" role="status">
        <h1>{refused || (me.done ? "おつかれさま！" : "送っています…")}</h1>
        {me.done && <p className="done-record">{me.recordText ?? "記録なし"}</p>}
        <p>{me.done ? "みんなが終わるのを待っています" : "この画面のままお待ちください"}</p>
      </section>
    );
  }
  if (!firstProblem) return null;
  return (
    <div
      className="play"
      style={{ "--tone": screenOf(event.id).tone } as CSSProperties}
      data-event={event.id}
      onContextMenu={(e) => e.preventDefault()}
    >
      <header>
        <Mark id={event.id} />
        <h1>{textOf(event).title}</h1>
        {!hideClock && <Clock leftMs={leftMs} />}
      </header>
      <Play
        problem={firstProblem}
        saved={saved.data}
        save={(data) => saveProgress(code, { roundId, data })}
        finish={(record: AnyRecord | null) => {
          // 送る前に読み込み直しても、同じ記録を送れるように残す。
          setFinished({ record });
          saveProgress(code, { roundId, data: null, finished: { record } });
        }}
        endAt={endAt}
      />
    </div>
  );
}

function Clock({ leftMs }: { leftMs: number }) {
  const [view] = useState({ leftMs });
  const left = useLeft(view);
  return <p className="play-clock" data-hurry={left < 5000}>あと<b>{Math.ceil(left / 1000)}</b></p>;
}
