/** どこに触れても、そこへ動くスライダー。標準のものは、つまみに正確に触れないと動かない端末がある。 */
export function Slider({ label, value, max, track, onChange }: {
  label: string; value: number; max: number; track: string; onChange: (value: number) => void;
}) {
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const rail = event.currentTarget.querySelector(".slider-rail")!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rail.left) / rail.width));
    onChange(Math.round(ratio * max));
  };
  return (
    <div className="slider">
      <span aria-hidden="true">{label}</span>
      <div
        className="slider-area"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event);
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && move(event)}
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
          if (step) onChange(Math.min(max, Math.max(0, value + step)));
        }}
      >
        <div className="slider-rail" style={{ background: track }}>
          <i style={{ left: `${(value / max) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
