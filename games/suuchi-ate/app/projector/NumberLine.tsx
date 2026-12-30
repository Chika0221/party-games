import type { CSSProperties } from "react";
import { buildAxis, placeOf, stackGuesses } from "@/shared/axis.mjs";
import { formatNumber } from "@/shared/number.mjs";
import type { Guess, Round } from "@/shared/types";

const BIG_COLUMNS = 8;
const BIG_ROWS = 3;
const COLUMNS = 10;
const ROWS = 7;

const place = (at: number) => ({ "--at": at }) as CSSProperties;
const isTop = (guess: Guess) => typeof guess.place === "number";

/** 予想を積み上げた数直線。正解の針は、発表の場面だけに出る。 */
export function NumberLine({ round, guesses, moving }: { round: Round; guesses: Guess[]; moving: boolean }) {
  const { question, answer } = round;
  const axis = buildAxis({
    ...question,
    values: guesses.map((guess) => guess.value),
    must: answer ? [answer.value, ...guesses.filter(isTop).map((guess) => guess.value)] : [],
  });
  const done = answer !== null && !moving;
  const order = (guess: Guess) => (done && typeof guess.place === "number" ? guess.place : 9);
  const sorted = [...guesses].sort((a, b) => order(a) - order(b) || a.value - b.value);
  // 人数が少ないときは、数も入れた大きな札にする。
  const roomy = stackGuesses(sorted, axis, BIG_COLUMNS);
  const big = guesses.length <= 12 && roomy.columns.every((column) => column.length <= BIG_ROWS);
  const { columns, left, right } = big ? roomy : stackGuesses(sorted, axis, COLUMNS);

  return (
    <div className="line" data-big={big}>
      <Outside side="left" guesses={left} unit={question.unit} />
      <div className="line-body">
        <div className="columns">
          {columns.map((column, i) => {
            const shown = column.length > ROWS ? ROWS - 1 : column.length;
            return (
              <ul key={i}>
                {column.slice(0, shown).map((guess) => (
                  <li key={guess.id} data-place={done ? guess.place : null} data-long={[...guess.name].length > 6}>
                    {big && <b>{formatNumber(guess.value)}</b>}
                    <span>{done && isTop(guess) && <i>{guess.place}</i>}{guess.name}</span>
                  </li>
                ))}
                {column.length > shown && <li className="more">ほか{column.length - shown}人</li>}
              </ul>
            );
          })}
        </div>
        <div className="ruler">
          {axis.minor.map((at) => <i key={at} className="minor" style={place(at)} />)}
          {axis.ticks.map(({ value, at }) => <span key={value} style={place(at)}>{formatNumber(value)}</span>)}
          {[...columns.flat()].map((guess) => <i key={guess.id} className="pin" style={place(placeOf(axis, guess.value))} />)}
        </div>
        {answer && (
          <div className="needle" data-moving={moving} style={{ ...place(placeOf(axis, answer.value)), animationDuration: `${Math.max(answer.needleMs, 1)}ms` }}>
            <b>{moving ? "？" : "正解"}</b>
          </div>
        )}
      </div>
      <Outside side="right" guesses={right} unit={question.unit} />
    </div>
  );
}

function Outside({ side, guesses, unit }: { side: "left" | "right"; guesses: Guess[]; unit: string }) {
  if (guesses.length === 0) return null;
  const isLeft = side === "left";
  const values = guesses.map((guess) => guess.value);
  const far = isLeft ? Math.min(...values) : Math.max(...values);
  return (
    <div className="outside">
      <p>{isLeft ? "もっと左に" : "もっと右に"}<b>{guesses.length}人</b></p>
      <p>{guesses.length > 1 && (isLeft ? "最小 " : "最大 ")}{formatNumber(far)}{unit}</p>
      <span aria-hidden="true">{isLeft ? "◀" : "▶"}</span>
    </div>
  );
}
