import type { CSSProperties } from "react";
import { goalOf } from "@/app/components/Rule";
import type { Card, Views } from "@/shared/types";
import { FitNames } from "./FitNames";

type Round = NonNullable<Views["projector"]["round"]>;

/** これより多いときは「ほか○人」にまとめて、読める大きさを保つ。 */
const NAMES_SHOWN = 30;

/** 札の横の枚数。20枚でも名前が読める大きさにする。 */
const columnsOf = (count: number) => (count <= 6 ? 3 : count <= 12 ? 4 : 5);

/** 開票。左に全部の札、右にいまめくった札と、残っている中での1番。 */
export function Reveal({ round, cards }: { round: Round; cards: Card[] }) {
  const { last, leader } = round;
  const cols = columnsOf(cards.length);
  const current = cards.find((card) => card.number === last?.number);
  return (
    <div className="reveal">
      <ol className="board" data-size={cards.length > 12 ? "l" : cards.length > 6 ? "m" : "s"} style={{ "--cols": cols, "--rows": Math.ceil(cards.length / cols) } as CSSProperties}>
        {cards.map((card) => (
          <li
            key={card.number}
            className="card"
            data-state={card.number === round.banned ? "banned" : stateOf(card)}
            data-new={card.number === last?.number}
            data-leader={card.number === leader?.number}
          >
            <b className="num">{card.number}</b>
            <span>{card.number === round.banned ? "禁止" : cardText(card)}</span>
          </li>
        ))}
      </ol>
      <section className="spot" data-state={current ? stateOf(current) : "closed"}>
        {current?.open ? (
          <div key={current.number} className="spot-card">
            <b className="spot-number num">{current.number}</b>
            <p className="stamp">{current.count === 0 ? "だれもいない" : current.count === 1 ? "ひとりだけ！" : `${current.count}人かぶり`}</p>
            <Names names={current.names} />
          </div>
        ) : (
          <div className="spot-card">
            <p className="spot-wait">開票します</p>
            <p>{round.twist === "reverse" ? "小さい数" : "大きい数"}から順に、めくります</p>
          </div>
        )}
        <p className="leader">
          <span>いま、ひとりだけで{goalOf(round)}</span>
          {leader ? <strong key={leader.number}><b className="num">{leader.number}</b>{leader.name}</strong> : <strong>まだ、いません</strong>}
        </p>
      </section>
    </div>
  );
}

function Names({ names }: { names: string[] }) {
  const shown = names.length > NAMES_SHOWN ? [...names.slice(0, NAMES_SHOWN), `ほか${names.length - NAMES_SHOWN}人`] : names;
  return <FitNames names={shown.map((name) => ({ key: name, name }))} max={names.length === 1 ? 4.2 : 2.6} />;
}

const stateOf = (card: Card) => (!card.open ? "closed" : card.count === 0 ? "empty" : card.count === 1 ? "alone" : "clash");

const cardText = (card: Card) =>
  !card.open ? "" : card.count === 0 ? "なし" : card.count === 1 ? card.names[0] : `${card.count}人かぶり`;
