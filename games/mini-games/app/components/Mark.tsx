import { screenOf } from "@/app/events";
import type { EventId } from "@/shared/types";

/** 種目の印。色が見分けにくくても、形で分かる。 */
export function Mark({ id, className = "" }: { id: EventId; className?: string }) {
  const { mark, tone } = screenOf(id);
  return (
    <svg viewBox="0 0 24 24" className={`mark ${className}`} aria-hidden="true">
      <path d={mark} fill={tone} stroke="var(--color-ink)" strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}
