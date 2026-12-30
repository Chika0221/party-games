import { useLeft } from "@/app/lib/clock";

export function Countdown({ view }: { view: { leftMs: number | null } }) {
  const count = Math.max(1, Math.ceil(useLeft(view) / 1000));
  return <p className="countdown" role="timer"><b key={count}>{count}</b></p>;
}
