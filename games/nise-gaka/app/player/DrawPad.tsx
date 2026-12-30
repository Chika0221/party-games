import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from "react";
import { paintOf } from "@/app/components/Atelier";
import { Picture, toPath } from "@/app/components/Picture";
import { CANVAS, STROKE_MAX, STROKE_MIN, extendStroke, strokeLength, thinStroke } from "@/shared/stroke.mjs";
import type { Clock, Stroke } from "@/shared/types";

/** 自分の番のキャンバス。描いた線は、決定するまでほかの人に送らない。 */
export function DrawPad({ strokes, no, clock, disabled, onDecide }: {
  strokes: Stroke[]; no: number; clock: Clock; disabled: boolean; onDecide: (points: number[]) => Promise<boolean>;
}) {
  const [line, setLine] = useState<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [note, setNote] = useState("");
  /** 指の動きは描画より速く届くので、最新の線はここに持つ。 */
  const points = useRef<number[]>([]);
  const pointer = useRef<number | null>(null);
  const sent = useRef(false);

  function update(next: number[]) {
    points.current = next;
    setLine(next);
  }

  async function decide() {
    if (sent.current) return;
    sent.current = true;
    if (!(await onDecide(thinStroke(points.current)))) sent.current = false;
  }

  // 時間切れのときは、描きかけでも、そこまでの線で決める。
  const timeUp = useEffectEvent(() => {
    pointer.current = null;
    setDrawing(false);
    if (strokeLength(points.current) >= STROKE_MIN) void decide();
  });
  useEffect(() => {
    const timer = setTimeout(() => timeUp(), clock.leftMs);
    return () => clearTimeout(timer);
  }, [clock]);

  function add(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const moves = event.nativeEvent.getCoalescedEvents?.() ?? [];
    let next = points.current;
    for (const { clientX, clientY } of moves.length > 0 ? moves : [event.nativeEvent]) {
      next = extendStroke(next, ((clientX - box.left) / box.width) * CANVAS, ((clientY - box.top) / box.height) * CANVAS);
    }
    if (next !== points.current) update(next);
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    // 2本目の指と、右クリックでは描かない。描き終えた線は「やり直し」で消す。
    if (disabled || pointer.current !== null || points.current.length > 0 || event.button !== 0) return;
    event.preventDefault();
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrawing(true);
    setNote("");
    add(event);
  }

  function up(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    setDrawing(false);
    if (strokeLength(points.current) < STROKE_MIN) {
      update([]);
      setNote("短すぎます。もう少し長く描こう");
    }
  }

  const left = Math.max(0, 1 - strokeLength(line) / STROKE_MAX);
  const ready = line.length > 0 && !drawing;
  return (
    <>
      <div className="frame is-mine">
        <div
          className="pad"
          onPointerDown={down}
          onPointerMove={(event) => pointer.current === event.pointerId && add(event)}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(event) => event.preventDefault()}
        >
          <Picture strokes={strokes} tags label="自分の組の絵" />
          <svg className="picture live" viewBox={`0 0 ${CANVAS} ${CANVAS}`} aria-hidden="true">
            {line.length > 0 && <path className="ink" d={toPath(line)} stroke={paintOf(no)} />}
          </svg>
          {line.length === 0 && <p className="pad-hint">ここに1筆だけ描こう</p>}
        </div>
      </div>
      <div className="meter" role="img" aria-label={`残りの長さ ${Math.round(left * 100)}%`}>
        <small>{note || (left < 0.01 ? "ここまで！" : "残りの長さ")}</small>
        <span><i style={{ width: `${left * 100}%`, background: paintOf(no) }} /></span>
      </div>
      <div className="pad-buttons">
        <button className="btn" disabled={!ready || disabled} onClick={() => update([])}>やり直し</button>
        <button className="btn btn-main" disabled={!ready || disabled} onClick={() => void decide()}>これで決定</button>
      </div>
    </>
  );
}
