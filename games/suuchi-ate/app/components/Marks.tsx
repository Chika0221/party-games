import { CATEGORIES, GAME_TITLE } from "@/shared/constants.mjs";
import type { Measure, Question } from "@/shared/types";

/** 題名。下に定規を敷く。 */
export function Logo({ as: Tag = "p" }: { as?: "h1" | "p" }) {
  return <Tag className="logo">{GAME_TITLE}</Tag>;
}

export const MEASURES: Record<Measure, { label: string; hint: string; icon: string }> = {
  diff: { label: "差でくらべる", hint: "正解との差が小さい人が勝ち", icon: "±" },
  ratio: { label: "何倍ちがうかでくらべる", hint: "2倍と半分は、同じ近さ", icon: "×" },
};

export function MeasureTag({ measure, hint = false }: { measure: Measure; hint?: boolean }) {
  const { label, icon, hint: text } = MEASURES[measure];
  return (
    <span className="tag" data-measure={measure}>
      <b aria-hidden="true">{icon}</b> {label}
      {hint && <small>（{text}）</small>}
    </span>
  );
}

export function categoryOf(id: Question["category"]) {
  return CATEGORIES.find((category) => category.id === id) ?? { id, label: "司会者の問題", icon: "🎤" };
}

export function CategoryTag({ id }: { id: string }) {
  const { label, icon } = categoryOf(id);
  return <span className="tag"><span aria-hidden="true">{icon}</span> {label}</span>;
}
