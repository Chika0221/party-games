import { useCountdown } from "@/app/lib/useCountdown";

export function Timer({ msLeft }: { msLeft: number | null }) {
  const seconds = useCountdown(msLeft);
  if (seconds === null) return null;
  return (
    <p className="timer" data-hurry={seconds <= 10}>
      のこり<b>{seconds}</b>秒
    </p>
  );
}
