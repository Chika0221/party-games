import { useState } from "react";
import { MEASURES } from "@/app/components/Marks";
import { TOPIC_MAX, UNIT_MAX } from "@/shared/constants.mjs";
import { formatNumber, parseNumber } from "@/shared/number.mjs";
import type { Measure } from "@/shared/types";
import type { Send } from "./HostScreen";

export function CustomForm({ disabled, send }: { disabled: boolean; send: Send }) {
  const [text, setText] = useState("");
  const [unit, setUnit] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [measure, setMeasure] = useState<Measure>("diff");
  const answer = parseNumber(answerText);
  return (
    <form
      className="grid gap-3 pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send("next", { custom: { text, unit, answer, measure } });
      }}
    >
      <label className="font-bold">
        問題（{TOPIC_MAX}文字まで）
        <input className="field" value={text} maxLength={TOPIC_MAX} autoComplete="off" placeholder="例: この部屋にいすは何こ？" onChange={(event) => setText(event.target.value)} />
      </label>
      <div className="grid grid-cols-[2fr_1fr] gap-3">
        <label className="font-bold">
          正解
          <input className="field" value={answerText} inputMode="decimal" maxLength={24} autoComplete="off" onChange={(event) => setAnswerText(event.target.value)} />
        </label>
        <label className="font-bold">
          単位
          <input className="field" value={unit} maxLength={UNIT_MAX} autoComplete="off" placeholder="なしでも可" onChange={(event) => setUnit(event.target.value)} />
        </label>
      </div>
      <p role="status">{answerText && (answer === null ? "正解は数で入れてください" : `正解: ${formatNumber(answer)}${unit}`)}</p>
      <fieldset className="grid gap-2">
        <legend className="font-bold">近さの測り方</legend>
        {(Object.keys(MEASURES) as Measure[]).map((id) => (
          <label key={id} className="flex min-h-11 items-center gap-2">
            <input type="radio" className="size-5" name="measure" checked={measure === id} onChange={() => setMeasure(id)} />
            <span><b>{MEASURES[id].label}</b>（{MEASURES[id].hint}）</span>
          </label>
        ))}
      </fieldset>
      <button className="btn btn-main" disabled={disabled || !text.trim() || answer === null}>この問題を出す</button>
      <p className="text-soft">作った問題は、すぐに出題されます。</p>
    </form>
  );
}
