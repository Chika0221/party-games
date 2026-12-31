import { useState } from "react";
import { Link, navigate, useWaitingText, type RoomStatus } from "party-kit/client";
import { CODE_LENGTH, normalizeCode } from "party-kit/shared";

/** 部屋コードを入れて、指定の画面へ移る。 */
export function CodeForm({ path, label }: { path: string; label: string }) {
  const [value, setValue] = useState("");
  const code = normalizeCode(value);
  const ready = [...code].length === CODE_LENGTH;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) navigate(`${path}?room=${encodeURIComponent(code)}`);
      }}
    >
      <label className="flex flex-col gap-2 font-bold text-on-surface-variant">
        部屋コード（{CODE_LENGTH}文字）
        <input
          className="brutal-border p-4 text-2xl outline-none focus:brutal-shadow-sm bg-white rounded-md uppercase w-full"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={8}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </label>
      <button
        disabled={!ready}
        className="bg-primary-container brutal-border brutal-shadow brutal-interactive text-on-primary-container font-bold text-2xl py-4 rounded-md disabled:opacity-50 disabled:pointer-events-none"
      >
        {label}
      </button>
    </form>
  );
}

/** 部屋に入れるまでの案内。どの状態でも、次にできることを出す。 */
export function RoomGate({ path, code, status }: { path: string; code: string; status: RoomStatus }) {
  const missing = !code || status === "not_found";
  const waiting = useWaitingText();
  return (
    <main className="flex-1 flex flex-col items-center justify-center p-4">
      <div className="bg-surface brutal-border brutal-shadow p-8 max-w-md w-full flex flex-col gap-6 rounded-xl">
        <h1 className="text-2xl font-bold">
          {missing
            ? waiting ?? (code ? "部屋が見つかりません" : "部屋コードを入力してください")
            : status === "not_host" ? "この端末では司会者の操作はできません" : "接続中…"}
        </h1>
        {missing && <CodeForm path={path} label="入る" />}
        {status === "not_host" && <p>部屋を作ったときと同じ端末・同じブラウザで開いてください。</p>}
        <Link href="/" className="underline">最初の画面へ</Link>
      </div>
    </main>
  );
}

export function OfflineBar({ online }: { online: boolean }) {
  const waiting = useWaitingText();
  if (online) return null;
  return (
    <p role="status" className="fixed inset-x-0 top-0 z-[60] p-2 bg-on-background text-white text-center font-bold">
      {waiting ?? "通信が切れました。再接続しています…"}
    </p>
  );
}

export function ErrorText({ children }: { children: string }) {
  return <p role="alert" className="text-error font-bold empty:hidden">{children}</p>;
}
