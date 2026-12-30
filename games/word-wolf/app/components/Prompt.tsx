import { PROMPTS, PROMPT_MS } from "@/shared/constants.mjs";

/** 話のきっかけ。30秒ごとに替わり、大画面とスマホで同じものを出す。 */
export function Prompt({ round, elapsedMs }: { round: { id: number }; elapsedMs: number }) {
  const text = PROMPTS[(round.id * 5 + Math.floor(elapsedMs / PROMPT_MS)) % PROMPTS.length];
  return (
    <div className="prompt">
      <small>話にこまったら</small>
      <p key={text}>{text}</p>
    </div>
  );
}
