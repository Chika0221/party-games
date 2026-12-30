import { useCallback, useEffect, useRef, useState } from "react";
import { playSound, type SoundName } from "@/app/lib/sound";
import type { Phase } from "@/shared/types";

const BY_PHASE: Partial<Record<Phase, SoundName>> = { draw: "draw", talk: "talk", vote: "vote", guess: "guess", result: "unveil" };

/** 場面が変わったときと、残り5秒に音を鳴らす。「音を出す」を押すまでは鳴らさない。 */
export function useSounds(phase: Phase | undefined, secondsLeft: number | null) {
  const audio = useRef<AudioContext | null>(null);
  const [on, setOn] = useState(false);

  const play = useCallback((name: SoundName) => {
    if (audio.current) playSound(audio.current, name);
  }, []);

  useEffect(() => {
    const name = phase && BY_PHASE[phase];
    if (name) play(name);
  }, [phase, play]);

  useEffect(() => {
    if (secondsLeft !== null && secondsLeft >= 1 && secondsLeft <= 5) play("tick");
  }, [secondsLeft, play]);

  function toggle() {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setOn(false);
    } else {
      audio.current = new AudioContext();
      play("tick");
      setOn(true);
    }
  }
  return { on, toggle, play };
}
