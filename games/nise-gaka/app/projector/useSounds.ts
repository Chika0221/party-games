import { useEffect, useRef } from "react";
import { play, type SoundName } from "@/app/lib/sound";
import type { Phase } from "@/shared/types";

const BY_PHASE: Partial<Record<Phase, SoundName>> = { draw: "draw", talk: "talk", vote: "vote", guess: "guess", result: "unveil" };

/** 場面が変わったときと、残り5秒に音を鳴らす。途中の場面で開き直したときは、その場面の音は鳴らさない。 */
export function useSounds(phase: Phase | undefined, secondsLeft: number | null) {
  const last = useRef(phase);
  useEffect(() => {
    const name = phase && BY_PHASE[phase];
    if (last.current && last.current !== phase && name) play(name);
    last.current = phase;
  }, [phase]);

  useEffect(() => {
    if (secondsLeft !== null && secondsLeft >= 1 && secondsLeft <= 5) play("tick");
  }, [secondsLeft]);
}
