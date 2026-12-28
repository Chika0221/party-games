import { ROUNDS_MAX, ROUNDS_MIN } from "@/shared/constants.mjs";

type Props = { value: number; min?: number; onChange: (value: number) => void };

export function RoundsStepper({ value, min = ROUNDS_MIN, onChange }: Props) {
  return (
    <div className="stepper">
      <button type="button" aria-label="1問減らす" disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-live="polite">
        <span key={value}>{value}</span>
      </output>
      <button type="button" aria-label="1問増やす" disabled={value >= ROUNDS_MAX} onClick={() => onChange(value + 1)}>
        ＋
      </button>
    </div>
  );
}
