import { GAME_TITLE } from "@/shared/constants.mjs";

/** 題名の先頭の数字を、ゲーム機のボタンに見立てる。 */
export function Logo({ as: Tag = "p" }: { as?: "p" | "h1" }) {
  const [, number, rest] = GAME_TITLE.match(/^(\d+)(.*)$/)!;
  return <Tag className="logo"><b>{number}</b>{rest}</Tag>;
}
