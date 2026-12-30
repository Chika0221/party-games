import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Person } from "@/shared/types";

/** 名札の、文字の大きさに対する余白・行の高さ・すき間。globals.css の .tag と合わせる。 */
const PAD = 1.1;
const LINE = 1.7;
const GAP = 0.32;

const widthOf = (name: string) =>
  [...name].reduce((sum, char) => sum + (char.codePointAt(0)! < 0x250 ? 0.72 : char.codePointAt(0)! > 0xffff ? 1.4 : 1), 0) + PAD;

/** すべての名札が箱に収まる、いちばん大きい文字の大きさ。 */
function fit(names: string[], width: number, height: number, max: number) {
  const widths = names.map(widthOf);
  for (let size = max; size > 8; size -= size > 30 ? 2 : 0.5) {
    let rows = 1;
    let used = 0;
    let ok = true;
    for (const item of widths) {
      const own = item * size;
      if (own > width) ok = false;
      if (used > 0 && used + GAP * size + own > width) {
        rows += 1;
        used = own;
      } else {
        used += (used > 0 ? GAP * size : 0) + own;
      }
    }
    if (ok && rows * LINE * size + (rows - 1) * GAP * size <= height) return size;
  }
  return 8;
}

/** 人数と箱の大きさに合わせて、文字を自動で変える名札。shown を渡すと、その人数だけを見せる。 */
export function FitTags({ people, max = 80, shown = people.length }: { people: Person[]; max?: number; shown?: number }) {
  const ref = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current!;
    const measure = () => setBox({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const size = box.width ? fit(people.map((p) => p.name), box.width - 2, box.height - 2, max) : 0;
  return (
    <ul ref={ref} className="tags" style={{ fontSize: `${size}px` }}>
      {people.map((person, index) => (
        <li key={person.id} className="tag" data-hidden={index >= shown} style={{ "--i": index, "--turn": `${((index * 47) % 70) - 35}deg` } as CSSProperties}>
          {person.name}
        </li>
      ))}
    </ul>
  );
}
