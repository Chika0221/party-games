"use client";

import { useEffect } from "react";

const TARGET = "button, a.btn, .choice";

function targetOf(event: Event) {
  const found = event.target instanceof Element ? event.target.closest<HTMLElement>(TARGET) : null;
  return found instanceof HTMLButtonElement && found.disabled ? null : found;
}

/** 押した場所から広がる輪。押した直後に画面が切り替わっても見えるよう、ボタンの外側に置く。 */
function ring(target: HTMLElement, x: number, y: number) {
  const mark = document.createElement("i");
  mark.className = "tap-ring";
  mark.setAttribute("aria-hidden", "true");
  mark.style.left = `${x}px`;
  mark.style.top = `${y}px`;
  mark.style.color = getComputedStyle(target.querySelector(":scope > span") ?? target).color;
  document.body.append(mark);
  mark
    .animate([{ transform: "scale(0.2)", opacity: 0.9 }, { transform: "scale(1)", opacity: 0 }], { duration: 420, easing: "ease-out" })
    .finished.catch(() => {})
    .finally(() => mark.remove());
}

function respond(target: HTMLElement, x: number, y: number) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    target.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 200 });
    return;
  }
  target.animate([{ scale: "1" }, { scale: "0.94", offset: 0.3 }, { scale: "1.03", offset: 0.7 }, { scale: "1" }], { duration: 260, easing: "ease-out" });
  ring(target, x, y);
}

/** すべてのボタンに共通の手ごたえ。ボタンごとの実装はいらない。 */
export function TapFeedback() {
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const target = event.button === 0 ? targetOf(event) : null;
      if (target) respond(target, event.clientX, event.clientY);
    };
    const onClick = (event: MouseEvent) => {
      const target = targetOf(event);
      if (!target) return;
      // ラベルを押すと、中の入力欄でもう一度 click が起きる。
      if (target.matches(".choice") && !(event.target instanceof HTMLInputElement)) return;
      // 一覧をスクロールしただけでは振動させない。対応していない端末では何も起きない。
      navigator.vibrate?.(12);
      // キーボードで押したときは pointerdown が起きない。
      if (event.detail === 0 && !target.matches(".choice")) {
        const box = target.getBoundingClientRect();
        respond(target, box.left + box.width / 2, box.top + box.height / 2);
      }
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
