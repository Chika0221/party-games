import { useState } from "react";
import { MEASURES } from "@/app/components/Marks";
import { CATEGORIES, POLL_MIN } from "@/shared/constants.mjs";
import { formatNumber } from "@/shared/number.mjs";
import type { ListItem } from "@/shared/types";
import type { Send } from "./HostScreen";

/** 内蔵の問題の一覧。司会者も楽しめるように、正解は「正解を見る」を押すまで伏せる。 */
export function QuestionList({ list, players, disabled, send }: { list: ListItem[]; players: number; disabled: boolean; send: Send }) {
  const [category, setCategory] = useState(CATEGORIES[0].id);
  const [open, setOpen] = useState<string[]>([]);
  const few = category === "here" && players < POLL_MIN;
  return (
    <div className="grid gap-2 pt-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="分野">
        {CATEGORIES.map(({ id, label, icon }) => (
          <button key={id} className="btn" aria-pressed={id === category} onClick={() => setCategory(id)}>{icon} {label}</button>
        ))}
      </div>
      {few && <p>{POLL_MIN}人以上のときに出せます。</p>}
      <ul className="divide-y divide-line">
        {list.filter((item) => item.category === category).map((item) => (
          <li key={item.id} className="grid gap-1 py-2">
            <span className="font-bold">{item.text}</span>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-2">
                {item.answer === null ? "正解はその場の集計" : open.includes(item.id) ? (
                  <b>{formatNumber(item.answer)}{item.unit}</b>
                ) : (
                  <button className="btn" onClick={() => setOpen([...open, item.id])}>正解を見る</button>
                )}
                <small>{MEASURES[item.measure].label}</small>
              </span>
              <button className="btn" disabled={disabled || item.used || few} onClick={() => void send("next", { questionId: item.id })}>
                {item.used ? "出題ずみ" : "これを出す"}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
