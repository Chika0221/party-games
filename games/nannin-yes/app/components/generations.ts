import { GENERATIONS } from "@/shared/constants.mjs";

/** まとめた世代は「小学6年生・中高生」のように並べる。 */
export const generationLabel = (ids: string[]) =>
  GENERATIONS.filter(({ id }) => ids.includes(id))
    .map(({ label }) => label)
    .join("・");
