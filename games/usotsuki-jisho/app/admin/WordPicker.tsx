import { useState } from "react";
import type { Send } from "@/app/lib/useSend";
import { FAKE_MAX, WORD_MAX, YOMI_MAX } from "@/shared/constants.mjs";
import type { Views } from "@/shared/types";

const FIELDS = [
  { key: "word", label: "言葉", max: WORD_MAX },
  { key: "yomi", label: "よみ", max: YOMI_MAX },
  { key: "meaning", label: "本物の意味", max: FAKE_MAX },
] as const;
const EMPTY = { word: "", yomi: "", meaning: "" };

/** 次に出す言葉を決める。本物の意味は、ここと確認の画面にだけ出る。 */
export function WordPicker({ next, disabled, send }: {
  next: NonNullable<Views["host"]["next"]>; disabled: boolean; send: Send;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  return (
    <section className="grid gap-3">
      <div className="entry">
        <p className="text-soft">次の言葉（まだ参加者には見えません）</p>
        <p className="entry-word">{next.word}<small>{next.yomi}</small></p>
        <p><strong>本物の意味</strong> {next.meaning}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={disabled} onClick={() => void send("shuffle_word")}>別の言葉にする</button>
        <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>自分で言葉を入れる</button>
      </div>
      {open && (
        <form
          className="grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!(await send("set_word", draft))) return;
            setDraft(EMPTY);
            setOpen(false);
          }}
        >
          {FIELDS.map(({ key, label, max }) => (
            <label key={key} className="font-bold">
              {label}（{max}文字まで）
              <input
                className="field"
                value={draft[key]}
                maxLength={max}
                autoComplete="off"
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            </label>
          ))}
          <button className="btn" disabled={disabled || FIELDS.some(({ key }) => !draft[key].trim())}>この言葉にする</button>
        </form>
      )}
    </section>
  );
}
