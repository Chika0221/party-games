import { useState } from "react";
import { OPTION_MAX, QUESTION_MAX } from "@/shared/constants.mjs";
import { TOPICS } from "@/shared/topics.mjs";

type Props = { usedIds: number[]; disabled: boolean; start: (payload: object) => Promise<boolean> };

/** 一覧から選んで出す。使ったお題は、同じ部屋では出せない。 */
export function TopicList({ usedIds, disabled, start }: Props) {
  const used = new Set(usedIds);
  const [word, setWord] = useState("");
  const shown = TOPICS.filter(({ question, a, b }) => `${question} ${a.text} ${b.text}`.includes(word.trim()));
  return (
    <details className="panel">
      <summary>一覧から選ぶ（残り{TOPICS.length - used.size}問）</summary>
      <label>
        しぼりこむ
        <input className="field" value={word} autoComplete="off" onChange={(event) => setWord(event.target.value)} />
      </label>
      <ul className="topics">
        {shown.map(({ id, question, a, b }) => (
          <li key={id}>
            <span>
              <b>{question}</b>
              <small>A {a.emoji}{a.text}　B {b.emoji}{b.text}</small>
            </span>
            <button className="btn" disabled={disabled || used.has(id)} aria-label={`「${question}」を出す`} onClick={() => void start({ topicId: id })}>
              {used.has(id) ? "使用ずみ" : "出す"}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li>見つかりません</li>}
      </ul>
    </details>
  );
}

const EMPTY = { question: "", emojiA: "", a: "", emojiB: "", b: "" };

/** その場で作って出す。 */
export function TopicForm({ disabled, start }: Omit<Props, "usedIds">) {
  const [custom, setCustom] = useState(EMPTY);
  const field = (key: keyof typeof EMPTY, label: string, max: number) => (
    <label>
      {label}
      <input className="field" value={custom[key]} maxLength={max} autoComplete="off" onChange={(event) => setCustom({ ...custom, [key]: event.target.value })} />
    </label>
  );
  return (
    <details className="panel">
      <summary>その場で作る</summary>
      <form
        className="topic-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await start({ custom })) setCustom(EMPTY);
        }}
      >
        <div className="wide">{field("question", `お題（${QUESTION_MAX}文字まで）`, QUESTION_MAX)}</div>
        {field("a", `A（${OPTION_MAX}文字まで）`, OPTION_MAX)}
        {field("emojiA", "Aの絵文字", 20)}
        {field("b", `B（${OPTION_MAX}文字まで）`, OPTION_MAX)}
        {field("emojiB", "Bの絵文字", 20)}
        <button className="btn wide" disabled={disabled || !custom.question.trim() || !custom.a.trim() || !custom.b.trim()}>このお題を出す</button>
      </form>
    </details>
  );
}
