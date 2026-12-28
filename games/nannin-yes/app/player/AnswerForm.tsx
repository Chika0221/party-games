"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Batsu, Maru } from "@/app/components/Marks";
import { Ruby } from "@/app/components/Ruby";

type Props = {
  head: ReactNode;
  /** 共有の端末で、だれの番かを示す名前。 */
  name: string | null;
  topicText: string;
  max: number;
  onCancel: (() => void) | null;
  /** 失敗したら理由を返す。成功したら空文字。 */
  onSubmit: (yes: boolean, guess: number) => Promise<string>;
};

export function AnswerForm({ head, name, topicText, max, onCancel, onSubmit }: Props) {
  const [yes, setYes] = useState<boolean | null>(null);
  /** 選んだほうを少しだけ見せてから、次の入力へ進む。 */
  const [picked, setPicked] = useState<boolean | null>(null);
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (picked === null) return;
    const timer = setTimeout(() => {
      setYes(picked);
      setPicked(null);
    }, 240);
    return () => clearTimeout(timer);
  }, [picked]);

  const guess = digits === "" ? null : Number(digits);
  const tooMany = guess !== null && guess > max;

  /** 2けたまで。3つ目を押したら、古い数字から消える。 */
  const press = (digit: string) => setDigits((now) => String(Number((now + digit).slice(-2))));

  async function submit() {
    if (yes === null || guess === null || tooMany) return;
    setBusy(true);
    const message = await onSubmit(yes, guess);
    setBusy(false);
    setError(message);
    // 送れたら、選んだ内容を端末に残さない。
    if (!message) {
      setYes(null);
      setDigits("");
    }
  }

  const topic = (
    <>
      {head}
      {name && (
        <p className="turn">
          <strong>{name}</strong>
          さんの番
        </p>
      )}
      <h1 className="phone-topic">
        <Ruby text={topicText} />
      </h1>
    </>
  );

  if (yes === null) {
    return (
      <section className="answer-yesno">
        <div className="answer-top">{topic}</div>
        <div className="fuda" data-picked={picked === null ? undefined : picked ? "yes" : "no"}>
          <button className="fuda-yes" disabled={picked !== null} onClick={() => setPicked(true)}>
            <Maru />
            <span>
              YES
            </span>
          </button>
          <button className="fuda-no" disabled={picked !== null} onClick={() => setPicked(false)}>
            <Batsu />
            <span>
              NO
            </span>
          </button>
        </div>
        {onCancel && (
          <button className="btn btn-line" onClick={onCancel}>
            変更をやめる
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="answer-guess">
      <div className="answer-top">{topic}</div>
      <p className="guess-ask">
        YESの人は、自分も入れて何人？
      </p>
      <p className="guess-value" data-empty={guess === null} data-over={tooMany} aria-live="polite">
        <b key={digits}>{guess ?? "？"}</b>
        <span>
          人 / {max}人中
        </span>
      </p>
      <p className="error" role="alert">
        {tooMany ? `今の参加者は${max}人です` : error}
      </p>
      <div className="keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <Key key={digit} digit={digit} onPress={press} />
        ))}
        <button type="button" onClick={() => setDigits("")}>
          消す
        </button>
        <Key digit="0" onPress={press} />
        <button type="button" onClick={() => { setYes(null); setDigits(""); }}>
          戻る
        </button>
      </div>
      <button className="btn btn-main btn-big" disabled={busy || guess === null || tooMany} onClick={submit}>
        {busy ? "送信中…" : "決定"}
      </button>
    </section>
  );
}

function Key({ digit, onPress }: { digit: string; onPress: (digit: string) => void }) {
  return (
    <button type="button" onClick={() => onPress(digit)}>
      {digit}
    </button>
  );
}
