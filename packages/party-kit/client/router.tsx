import { useSyncExternalStore, type ComponentProps } from "react";
import { normalizeCode } from "../shared/index.mjs";
import { BASE_PATH, withBase } from "./browser";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("popstate", notify);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("popstate", notify);
  };
}

/** 今の画面。path は /ゲーム名 と末尾の / を除いたもので、入口なら "/"。code は ?room= の部屋コードで、なければ空。 */
export function usePage() {
  const url = useSyncExternalStore(subscribe, () => window.location.pathname + window.location.search);
  const { pathname, searchParams } = new URL(url, window.location.origin);
  return {
    path: pathname.slice(BASE_PATH.length).replace(/\/+$/, "") || "/",
    code: normalizeCode(searchParams.get("room")),
  };
}

/**
 * 読み込み直さずに画面を移る。保存が禁止された環境でも、司会者の合言葉が消えないようにする。
 * @param path / で始める。/ゲーム名 は付けない
 */
export function navigate(path: string) {
  window.history.pushState(null, "", withBase(path));
  window.scrollTo(0, 0);
  notify();
}

/** 同じゲームの中へのリンク。 */
export function Link({ href, ...props }: ComponentProps<"a"> & { href: string }) {
  return (
    <a
      {...props}
      href={withBase(href)}
      onClick={(event) => {
        // 新しいタブで開く操作は、ブラウザに任せる。
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate(href);
      }}
    />
  );
}
