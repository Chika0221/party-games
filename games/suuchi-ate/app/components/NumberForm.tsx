import { useId, useRef, useState } from "react";
import { VALUE_MAX } from "@/shared/constants.mjs";
import { decimalsOf, formatNumber, parseNumber } from "@/shared/number.mjs";

type Limits = { unit: string; decimals: number; negative: boolean; percent: boolean; positive: boolean };

/** 入れた数の困るところ。なければ null。サーバーでも同じことを確かめる。 */
function problemOf(value: number | null, { decimals, negative, percent, positive }: Limits) {
  if (value === null) return "数だけを入れてください";
  if (Math.abs(value) > VALUE_MAX) return "1兆までの数にしてください";
  if (decimalsOf(value) > decimals) return decimals === 0 ? "小数は使えません" : `小数は${decimals}桁までです`;
  if (positive && value <= 0) return "0より大きい数にしてください";
  if (value < 0 && !negative) return "0以上の数にしてください";
  if (percent && value > 100) return "0〜100の数にしてください";
  return null;
}

/** 数の入力。スマホの数字キーで打て、「万」「億」を足せる。桁を間違えないように、読みやすい形も出す。 */
export function NumberForm({ limits, sent, disabled, onSend }: {
  limits: Limits; sent: number | null; disabled: boolean; onSend: (value: number) => Promise<boolean>;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const value = parseNumber(text);
  const problem = text.trim() ? problemOf(value, limits) : null;
  const ready = value !== null && !problem;
  const same = ready && value === sent;

  const edit = (next: string) => {
    setText(next);
    field.current?.focus();
  };
  // ボタンを押しても、数字キーを閉じない。
  const keepFocus = (event: React.PointerEvent) => event.preventDefault();

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !same) {
          void onSend(value);
          field.current?.blur();
        }
      }}
    >
      <label htmlFor={id} className="sr-only">あなたの答え</label>
      <div className="number-row">
        <input
          id={id}
          ref={field}
          className="number-field"
          value={text}
          inputMode={limits.decimals > 0 ? "decimal" : "numeric"}
          enterKeyHint="done"
          autoComplete="off"
          maxLength={24}
          placeholder="数を入れる"
          onChange={(event) => setText(event.target.value)}
        />
        <span className="number-unit">{limits.unit}</span>
      </div>
      <p className="number-read" data-problem={Boolean(problem)} role="status">
        {problem ?? (ready ? `${formatNumber(value)}${limits.unit}` : limits.decimals > 0 ? `小数も${limits.decimals}桁まで使えます` : " ")}
      </p>
      <div className="flex gap-2">
        {limits.negative && (
          <button type="button" className="btn flex-1" aria-label="プラスとマイナスを変える" onPointerDown={keepFocus} onClick={() => edit(/^[-−]/.test(text) ? text.slice(1) : `-${text}`)}>
            ＋/−
          </button>
        )}
        {!limits.percent && ["万", "億"].map((unit) => (
          <button
            key={unit}
            type="button"
            className="btn flex-1"
            disabled={parseNumber(`${text}${unit}`) === null}
            onPointerDown={keepFocus}
            onClick={() => edit(`${text}${unit}`)}
          >
            {unit}
          </button>
        ))}
        <button type="button" className="btn flex-1" disabled={!text} onPointerDown={keepFocus} onClick={() => edit("")}>消す</button>
      </div>
      <button className="btn btn-main btn-big" disabled={disabled || !ready || same}>
        {same ? "受け付けました" : sent === null ? "これで答える" : "答えを変える"}
      </button>
    </form>
  );
}
