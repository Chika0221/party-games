import { useEffect, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from "react";
import { Forger, Palette, WordText } from "@/app/components/Atelier";
import type { Views } from "@/shared/types";

type Me = NonNullable<Views["player"]["me"]>;

/** 押している間だけ見せる。のぞき見を防ぐため、指を離すか画面を離れると必ず隠す。 */
function useHold(onShow: () => void) {
  const [shown, setShown] = useState(false);
  const hide = () => setShown(false);

  useEffect(() => {
    const leave = () => setShown(false);
    window.addEventListener("blur", leave);
    document.addEventListener("visibilitychange", leave);
    return () => {
      window.removeEventListener("blur", leave);
      document.removeEventListener("visibilitychange", leave);
    };
  }, []);

  function show() {
    setShown(true);
    onShow();
  }

  return {
    shown,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        // 指が少しずれても、離すまでは見えたままにする。
        event.currentTarget.setPointerCapture(event.pointerId);
        show();
      },
      onPointerUp: hide,
      onPointerCancel: hide,
      onLostPointerCapture: hide,
      onKeyDown(event: KeyboardEvent) {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) show();
      },
      onKeyUp: hide,
      onBlur: hide,
      onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
    },
  };
}

/** 配られたときの、大きなお題カード。隠れている間の見た目は、どちらの役でも同じ。 */
export function SecretCard({ me, genre, onSeen }: { me: Me; genre: string; onSeen: () => void }) {
  const { shown, handlers } = useHold(onSeen);
  return (
    <div className="secret">
      <p className="genre">ジャンル<b>{genre}</b></p>
      <div className={shown ? "frame secret-frame is-open" : "frame secret-frame"}>
        <div className="secret-card" aria-live="polite">
          {!shown && <p className="secret-hidden">？</p>}
          {shown && me.role === "forger" && <><Forger /><p>あなたは</p><p className="secret-role">ニセ画家</p><p>お題を知っているふりをしよう！</p></>}
          {shown && me.word && <><Palette /><p>あなたは本物の画家。お題は</p><p className="secret-word"><WordText word={me.word} max={6} /></p></>}
        </div>
      </div>
      <button type="button" className="btn btn-main btn-big hold-button" {...handlers}>
        {shown ? "はなすと、かくれます" : "おしている間だけ、お題が見える"}
      </button>
    </div>
  );
}

/** 描いている間の、小さなお題の確認。 */
export function SecretStrip({ me, genre, onSeen }: { me: Me; genre: string; onSeen: () => void }) {
  const { shown, handlers } = useHold(onSeen);
  return (
    <div className="strip">
      <p aria-live="polite">
        {!shown && <><small>ジャンル</small><b>{genre}</b></>}
        {shown && me.role === "forger" && <><small>あなたは</small><b>ニセ画家</b></>}
        {shown && me.word && <><small>お題</small><b><WordText word={{ ...me.word, yomi: null }} max={9} /></b></>}
      </p>
      <button type="button" className="btn btn-small hold-button" {...handlers}>おして見る</button>
    </div>
  );
}
