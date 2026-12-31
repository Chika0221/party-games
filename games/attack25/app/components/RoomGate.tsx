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
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) navigate(`${path}?room=${encodeURIComponent(code)}`);
      }}
    >
      <label className="font-bold">
        部屋コード（{CODE_LENGTH}文字）
        <input
          className="card-field uppercase"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={8}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </label>
      <button className="card-button" disabled={!ready}>{label}</button>
    </form>
  );
}

/** 部屋に入れるまでの案内。どの状態でも、次にできることを出す。 */
export function RoomGate({ path, code, status }: { path: string; code: string; status: RoomStatus }) {
  const missing = !code || status === "not_found";
  const waiting = useWaitingText();
  return (
    <main className="studio min-h-dvh flex items-center justify-center p-4">
      <div className="card grid gap-4">
        <h1 className="text-xl font-black">
          {missing
            ? waiting ?? (code ? "部屋が見つかりません" : "部屋コードを入力してください")
            : status === "not_host" ? "この端末では司会者の操作はできません" : "接続中..."}
        </h1>
        {missing && <CodeForm path={path} label="入る" />}
        {status === "not_host" && <p>部屋を作ったときと同じ端末・同じブラウザで開いてください。</p>}
        <Link href="/" className="underline">最初の画面へ</Link>
      </div>
    </main>
  );
}
