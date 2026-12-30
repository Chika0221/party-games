import { Mark } from "@/app/components/Mark";
import { EVENT_IDS, textOf } from "@/app/events";
import type { EventId } from "@/shared/types";

export function pickRandom(count: number) {
  const rest = [...EVENT_IDS];
  return Array.from({ length: count }, () => rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
}

/** 押した順に並ぶ。もう一度押すと外れる。 */
export function EventPicker({ picked, shade, onChange }: {
  picked: EventId[]; shade: boolean; onChange: (events: EventId[]) => void;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => onChange(pickRandom(3))}>おまかせ3種目</button>
        <button className="btn" onClick={() => onChange(pickRandom(5))}>おまかせ5種目</button>
        <button className="btn" onClick={() => onChange([...EVENT_IDS])}>全部</button>
        <button className="btn" onClick={() => onChange([])}>選び直す</button>
      </div>
      <ul className="picker">
        {EVENT_IDS.map((id) => {
          const at = picked.indexOf(id);
          return (
            <li key={id}>
              <button aria-pressed={at >= 0} onClick={() => onChange(at >= 0 ? picked.filter((other) => other !== id) : [...picked, id])}>
                <Mark id={id} />
                <span>{textOf({ id, shade }).title}</span>
                {at >= 0 && <b><span className="sr-only">順番</span>{at + 1}</b>}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
