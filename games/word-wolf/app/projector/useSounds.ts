import { useEffect, useRef, useState } from "react";
import { playSound, type SoundName } from "@/app/lib/sound";
import type { Phase } from "@/shared/types";

const BY_PHASE: Partial<Record<Phase, SoundName>> = { vote: "vote", guess: "guess", result: "result" };

/** 場面が変わったときと、残り5秒に音を鳴らす。「音を出す」を押すまでは鳴らさない。 */
export function useSounds(phase: Phase | undefined, secondsLeft: number | null) {
  const audio = useRef<AudioContext | null>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const name = phase && BY_PHASE[phase];
    if (audio.current && name) playSound(audio.current, name);
  }, [phase]);

  useEffect(() => {
    if (audio.current && secondsLeft !== null && secondsLeft >= 1 && secondsLeft <= 5) playSound(audio.current, "tick");
  }, [secondsLeft]);

  function toggle() {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setOn(false);
    } else {
      audio.current = new AudioContext();
      playSound(audio.current, "tick");
      setOn(true);
    }
  }
  return { on, toggle };
}
