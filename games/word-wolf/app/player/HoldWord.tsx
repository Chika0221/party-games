import { useEffect, useState } from "react";
import { Moon, WordText } from "@/app/components/Night";
import type { Word } from "@/shared/types";

/** 押している間だけ言葉を出す。のぞき見を防ぐため、指を離すか画面を離れると必ず隠す。 */
export function HoldWord({ word, onSeen }: { word: Word; onSeen: () => void }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const hide = () => setShown(false);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  function show() {
    setShown(true);
    onSeen();
  }

  return (
    <div className="hold">
      <div className={shown ? "hold-moon is-open" : "hold-moon"}>
        <Moon />
        <p aria-live="polite">
          {shown ? <><small>あなたの言葉</small><WordText word={word} max={7} /></> : <span className="hold-hidden">？</span>}
        </p>
      </div>
      <button
        type="button"
        className="btn btn-main btn-big hold-button"
        onPointerDown={(event) => {
          // 指が少しずれても、離すまでは見えたままにする。
          event.currentTarget.setPointerCapture(event.pointerId);
          show();
        }}
        onPointerUp={() => setShown(false)}
        onPointerCancel={() => setShown(false)}
        onLostPointerCapture={() => setShown(false)}
        onKeyDown={(event) => {
          if ((event.key === " " || event.key === "Enter") && !event.repeat) show();
        }}
        onKeyUp={() => setShown(false)}
        onBlur={() => setShown(false)}
        onContextMenu={(event) => event.preventDefault()}
      >
        {shown ? "はなすと、かくれます" : "おしている間だけ、言葉が見える"}
      </button>
    </div>
  );
}
