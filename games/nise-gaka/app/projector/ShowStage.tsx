import { useEffect, useEffectEvent, useState } from "react";
import { Fit, Forger, GroupBadge, Name, OUTCOMES, WordText } from "@/app/components/Atelier";
import { Picture } from "@/app/components/Picture";
import type { SoundName } from "@/app/lib/sound";
import type { GroupCard, Round } from "@/shared/types";

const CURTAIN_MS = 1200;
const BRUSH_MS = 480;
const DRUM_MS = 1300;

/** 1組の除幕。幕が開き、絵が描いた順に再生され、最後にニセ画家の筆だけが光る。 */
export function ShowStage({ group, round, count, play }: { group: GroupCard; round: Round; count: number; play: (name: SoundName) => void }) {
  const total = group.strokes?.length ?? 0;
  /** 0 は幕、1〜total は再生した筆の数、total + 1 で光る。 */
  const [step, setStep] = useState(() => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? total + 1 : 0));
  const lit = step > total;

  const playStep = useEffectEvent(() => play(step === 0 ? "curtain" : lit ? "unveil" : step === total ? "drum" : "brush"));
  useEffect(() => {
    playStep();
    if (step > total) return;
    const timer = setTimeout(() => setStep(step + 1), step === total ? DRUM_MS : step === 0 ? CURTAIN_MS : BRUSH_MS);
    return () => clearTimeout(timer);
  }, [step, total]);

  const { result, strokes } = group;
  if (!result) return null;
  const { icon, title, note } = OUTCOMES[result.outcome];
  return (
    <div className="show">
      <div className="frame show-frame">
        {strokes
          ? <Picture strokes={strokes.slice(0, step)} animate tags={lit} litNo={lit ? result.forger?.no ?? null : null} label="この組の絵" />
          : <p className="closed">この絵は<br />公開しません</p>}
        <div className="curtain" aria-hidden="true"><i /><i /></div>
      </div>
      <div className="show-side">
        <p className="placard">
          <span><GroupBadge index={group.index} /><small>{group.index + 1}／{count}</small></span>
          {round.word && <span className="show-word"><small>お題</small><b><WordText word={round.word} max={8} /></b></span>}
        </p>
        {lit ? (
          <section className={`verdict verdict-${result.outcome}`}>
            <h2><i aria-hidden="true">{icon}</i>{title}</h2>
            <p>{note}</p>
            {result.forger && <p className="culprit"><Forger /><span><small>ニセ画家は</small><b><Fit text={result.forger.name} max={7} /></b></span></p>}
            {result.guess && <p className="answer">逆転の答え「<Fit text={result.guess.text} max={9} />」{result.guess.correct ? "○正解" : "×はずれ"}</p>}
          </section>
        ) : <p className="suspense">{step === total && total > 0 ? "ニセ画家の筆は…？" : step === 0 ? "いよいよ、お披露目！" : `${step}筆目`}</p>}
        {lit && result.outcome !== "draw" && (
          <ul className="tally">
            {result.members.map((m) => <li key={m.id}><Name text={m.name} max={5} /><b>{m.votes}票</b></li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
