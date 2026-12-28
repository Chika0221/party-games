import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

// 許可が必要なブラウザだけにある、傾きセンサーの許可を求める関数
type OrientationPermission = { requestPermission?: () => Promise<PermissionState> };

const orientationEvent = () =>
  (typeof DeviceOrientationEvent === "undefined" ? undefined : DeviceOrientationEvent) as unknown as
    | OrientationPermission
    | undefined;

/** スマホを伏せたかどうかを見張り、その間は画面のスリープを防ぐ。 */
export function useFaceDown(onFaceDown: () => void) {
  /** 許可が必要なブラウザ（iOS の Safari や新しい Chrome）では、求めるまで false。断られても、手で操作して遊べるので true にする。 */
  const [asked, setAsked] = useState(() => typeof orientationEvent()?.requestPermission !== "function");
  const [isFaceDown, setIsFaceDown] = useState(false);
  const wasFaceDown = useRef(false);
  const notifyFaceDown = useEffectEvent(onFaceDown);

  const ask = useCallback(async () => {
    try {
      await orientationEvent()?.requestPermission?.();
    } catch (error) {
      console.error(error);
    }
    setAsked(true);
  }, []);

  useEffect(() => {
    if (!asked) return;
    const handleOrientation = ({ beta }: DeviceOrientationEvent) => {
      // beta は -180〜180。180 か -180 に近いと、画面が下を向いている。
      if (beta === null) return;
      const down = Math.abs(beta) > 135;
      if (down === wasFaceDown.current) return;
      wasFaceDown.current = down;
      setIsFaceDown(down);
      if (down) notifyFaceDown();
    };
    window.addEventListener("deviceorientation", handleOrientation);
    return () => window.removeEventListener("deviceorientation", handleOrientation);
  }, [asked]);

  useEffect(() => {
    if (!asked) return;
    let stopped = false;
    let lock: WakeLockSentinel | undefined;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) void next.release();
        else lock = next;
      } catch (error) {
        console.error("Wake Lock error:", error);
      }
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release();
    };
  }, [asked]);

  return { isFaceDown, asked, ask };
}
