"use client";

import { useEffect, useRef } from "react";
import { Trash2, Undo2 } from "lucide-react";

// 手書きの座標はこの解像度で持つ。画面の大きさが変わっても絵がずれず、提出する PNG もこの大きさになる
export const DRAWING_WIDTH = 800;
export const DRAWING_HEIGHT = 600;
const LINE_WIDTH = 10;

export type Point = [number, number];
export type Stroke = Point[];

function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.clearRect(0, 0, DRAWING_WIDTH, DRAWING_HEIGHT);
  ctx.strokeStyle = "#000";
  ctx.fillStyle = "#000";
  ctx.lineWidth = LINE_WIDTH;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      // タップしただけの点も見えるように丸を描く
      const [x, y] = stroke[0];
      ctx.beginPath();
      ctx.arc(x, y, LINE_WIDTH / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    stroke.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }
}

/** 線を背景透過の PNG（data URL）にする。黄色いベスト回答のカードの上でもそのまま見えるよう透過にしている */
export function exportDrawing(strokes: Stroke[]) {
  const canvas = document.createElement("canvas");
  canvas.width = DRAWING_WIDTH;
  canvas.height = DRAWING_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawStrokes(ctx, strokes);
  return canvas.toDataURL("image/png");
}

export function DrawingPad({ strokes, onChange }: { strokes: Stroke[]; onChange: (strokes: Stroke[]) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 描いている途中の線。1点ごとに親を再レンダリングしないよう、指を離したときにまとめて渡す
  const drawingRef = useRef<{ pointerId: number; stroke: Stroke } | null>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawStrokes(ctx, strokes);
  }, [strokes]);

  const toPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(((e.clientX - rect.left) / rect.width) * DRAWING_WIDTH),
      Math.round(((e.clientY - rect.top) / rect.height) * DRAWING_HEIGHT),
    ];
  };

  const redrawWithCurrent = () => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx && drawingRef.current) drawStrokes(ctx, [...strokes, drawingRef.current.stroke]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // 2本目の指やペンは無視する
    if (drawingRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = { pointerId: e.pointerId, stroke: [toPoint(e)] };
    redrawWithCurrent();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const current = drawingRef.current;
    if (!current || current.pointerId !== e.pointerId) return;
    // 速く動かしたときに取りこぼした途中の点も拾って、線をなめらかにする
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    if (events.length > 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      for (const ev of events) {
        current.stroke.push([
          Math.round(((ev.clientX - rect.left) / rect.width) * DRAWING_WIDTH),
          Math.round(((ev.clientY - rect.top) / rect.height) * DRAWING_HEIGHT),
        ]);
      }
    } else {
      current.stroke.push(toPoint(e));
    }
    redrawWithCurrent();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const current = drawingRef.current;
    if (!current || current.pointerId !== e.pointerId) return;
    drawingRef.current = null;
    onChange([...strokes, current.stroke]);
  };

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvasRef}
        width={DRAWING_WIDTH}
        height={DRAWING_HEIGHT}
        aria-label="手書きの回答欄"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        // 描いている間に画面がスクロール・拡大しないようにする
        className="w-full aspect-[4/3] bg-white brutal-border brutal-shadow rounded-md touch-none select-none"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChange(strokes.slice(0, -1))}
          disabled={strokes.length === 0}
          className="flex-1 h-12 bg-surface brutal-border brutal-shadow-sm brutal-interactive flex items-center justify-center gap-2 rounded-md disabled:opacity-50 disabled:pointer-events-none"
        >
          <Undo2 className="w-5 h-5" />
          <span className="font-sans font-bold">戻す</span>
        </button>
        <button
          type="button"
          onClick={() => onChange([])}
          disabled={strokes.length === 0}
          className="flex-1 h-12 bg-surface brutal-border brutal-shadow-sm brutal-interactive flex items-center justify-center gap-2 rounded-md disabled:opacity-50 disabled:pointer-events-none"
        >
          <Trash2 className="w-5 h-5" />
          <span className="font-sans font-bold">全消し</span>
        </button>
      </div>
    </div>
  );
}
