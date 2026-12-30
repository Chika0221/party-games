type Props = {
  label: string;
  /** 「3回」の「回」。 */
  unit: string;
  value: number;
  /** よく使う数。1つ押すだけで決まる。 */
  presets: readonly number[];
  min?: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/** 出題数や回数を、決まった数のボタンでも、1つずつの増減でも選ぶ。見た目は各ゲームの .btn と .count-* で付ける。 */
export function CountPicker({ label, unit, value, presets, min = 1, max, disabled = false, onChange }: Props) {
  return (
    <div className="count-picker" role="group" aria-label={label}>
      <span className="count-label">{label}</span>
      <div className="count-presets">
        {presets.map((count) => (
          <button
            key={count}
            type="button"
            className="btn"
            aria-pressed={value === count}
            disabled={disabled || count < min || count > max}
            onClick={() => onChange(count)}
          >
            {count}{unit}
          </button>
        ))}
      </div>
      <div className="count-stepper">
        <button type="button" className="btn" aria-label={`1${unit}減らす`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output aria-live="polite">{value}{unit}</output>
        <button type="button" className="btn" aria-label={`1${unit}増やす`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>＋</button>
      </div>
    </div>
  );
}
