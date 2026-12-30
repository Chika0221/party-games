import { memo } from "react";
import type { Stroke } from "@/shared/types";
import { paintOf } from "./Atelier";

/** 点の間を曲線でつなぐ。 */
export function toPath(points: number[]) {
  const [x, y] = points;
  let path = `M${x} ${y}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    path += `Q${points[i]} ${points[i + 1]} ${(points[i] + points[i + 2]) / 2} ${(points[i + 1] + points[i + 3]) / 2}`;
  }
  return points.length > 2 ? `${path}L${points.at(-2)} ${points.at(-1)}` : path;
}

const inside = (value: number) => Math.min(966, Math.max(34, value));

/**
 * 組の絵。tags は描き始めに番号を付ける。litNo は、その番号の筆だけを光らせて、ほかを薄くする。
 * animate は、新しく増えた線を描くように出す。
 */
export const Picture = memo(function Picture({ strokes, tags = false, litNo = null, animate = false, label }: {
  strokes: Stroke[]; tags?: boolean; litNo?: number | null; animate?: boolean; label: string;
}) {
  // 光る筆は、ほかの線に隠れないよう最後に描く。
  const list = litNo === null ? strokes : [...strokes].sort((a, b) => Number(a.no === litNo) - Number(b.no === litNo));
  return (
    <svg className={`picture ${animate ? "is-animated" : ""}`} viewBox="0 0 1000 1000" role="img" aria-label={label}>
      {list.map(({ index, no, points, erased }) => (
        <g key={index} className={erased ? "is-erased" : litNo === null ? "" : no === litNo ? "is-lit" : "is-dim"}>
          {no === litNo && <path className="halo" d={toPath(points)} />}
          <path className="ink" d={toPath(points)} stroke={paintOf(no)} pathLength={1} />
        </g>
      ))}
      {tags && list.filter((s) => !s.erased && (litNo === null || s.no === litNo)).map(({ index, no, points }) => (
        <g key={index} className="tag" transform={`translate(${inside(points[0])} ${inside(points[1])})`}>
          <circle r="30" fill={paintOf(no)} />
          <text>{no}</text>
        </g>
      ))}
    </svg>
  );
});
