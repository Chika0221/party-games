import { useState, type ReactNode } from "react";
import { Link, navigate, useWaitingText, type RoomStatus } from "party-kit/client";
import { CODE_LENGTH, normalizeCode } from "party-kit/shared";
import { Logo } from "./Marks";

/** 部屋コードを入れて、指定の画面へ移る。 */
export function CodeForm({ path, label }: { path: string; label: string }) {
  const [code, setCode] = useState("");
  const ready = [...normalizeCode(code)].length === CODE_LENGTH;
  return (
    <form
      className="code-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) navigate(`${path}?room=${encodeURIComponent(normalizeCode(code))}`);
      }}
    >
      <label>
        <span className="field-label">
          部屋コード（4文字）
        </span>
        <input
          className="field code-input"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          maxLength={8}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </label>
      <button className="btn btn-ink" disabled={!ready}>
        {label}
      </button>
    </form>
  );
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="notice">
      <Logo />
      <h1>
        {title}
      </h1>
      {children}
      <Link href="/" className="btn btn-line">
        最初の画面へ
      </Link>
    </main>
  );
}

/** 部屋に入れるまでの案内。どの状態でも、次にできることを必ず出す。 */
export function RoomGate({ path, code, status }: { path: string; code: string; status: RoomStatus }) {
  const waiting = useWaitingText();
  if (!code || status === "not_found") {
    return (
      <Notice title={waiting ?? (code ? "部屋が見つかりません" : "部屋コードを入力してください")}>
        {code && !waiting && (
          <p>
            「{code}」の部屋は終了したか、コードが間違っています。
          </p>
        )}
        <CodeForm path={path} label="入る" />
      </Notice>
    );
  }
  if (status === "not_host") {
    return (
      <Notice title="この端末では司会者の操作はできません">
        <p>部屋を作ったときと同じ端末・同じブラウザで開いてください。</p>
      </Notice>
    );
  }
  return (
    <Notice title="接続中…">
    </Notice>
  );
}

export function OfflineBar({ online }: { online: boolean }) {
  const waiting = useWaitingText();
  if (online) return null;
  return (
    <p className="offline" role="status">
      {waiting ?? "通信が切れました。再接続しています…"}
    </p>
  );
}
