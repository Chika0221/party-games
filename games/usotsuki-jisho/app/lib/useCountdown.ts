import { useEffect, useState } from "react";

/** 残りの秒数。端末の時計のずれに左右されないよう、届いた残り時間を、受け取った時点から数える。 */
export function useCountdown(msLeft: number | null) {
  const [ticked, setTicked] = useState<{ from: number; seconds: number } | null>(null);

  useEffect(() => {
    if (msLeft === null) return;
    const end = performance.now() + msLeft;
    const timer = setInterval(() => {
      setTicked({ from: msLeft, seconds: Math.max(0, Math.ceil((end - performance.now()) / 1000)) });
    }, 200);
    return () => clearInterval(timer);
  }, [msLeft]);

  if (msLeft === null) return null;
  return ticked?.from === msLeft ? ticked.seconds : Math.ceil(msLeft / 1000);
}
