import { TWISTS } from "@/shared/constants.mjs";
import type { PublicView } from "@/shared/types";

type Round = NonNullable<PublicView["round"]>;

/** この回で目指す数。 */
export const goalOf = (round: Round) => (round.twist === "reverse" ? "いちばん大きい" : "いちばん小さい");

/** 1回目は、ゲームそのものの決まりを見せる。 */
export const twistTitle = ({ number, twist }: Round) => (number === 1 ? "小さい数が勝ち" : TWISTS[twist].title);

/** 決まりの説明。「禁止の数」では、使えない数を文に入れる。 */
export const twistText = ({ number, twist, banned }: Round) => {
  if (number === 1) return "ただし、だれかとかぶった数は消える";
  return twist === "ban" ? `前の回に勝った「${banned}」は使えない` : TWISTS[twist].text;
};

export const roundLabel = (view: PublicView) =>
  view.round!.isLast ? "最後の回" : `第${view.round!.number}回（全${view.totalRounds}回）`;

export function Prize({ round }: { round: Round }) {
  return (
    <>
      勝つと <b className="num">{round.prize}</b>点
      {round.carried > 0 && <span className="carried">持ち越し{round.carried}点こみ</span>}
    </>
  );
}

/** 題名の印。かぶった1が2枚と、ひとりだけの2。 */
export function Mark() {
  return (
    <span className="mark" aria-hidden="true">
      <i>1</i><i>1</i><i>2</i>
    </span>
  );
}
