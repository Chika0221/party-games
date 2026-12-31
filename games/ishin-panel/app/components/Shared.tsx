import { useState } from "react";
import { Link, navigate, useWaitingText, type RoomStatus } from "party-kit/client";
import { CODE_LENGTH, normalizeCode } from "party-kit/shared";
import { TEAMS } from "@/shared/constants.mjs";
import type { PublicView, TeamResult } from "@/shared/types";

export const teamName = (team: number) => `${TEAMS[team].mark} ${TEAMS[team].name}チーム`;

export function resultText(result: TeamResult) {
  return {
    none: "回答なし",
    split: "票が割れて失敗",
    lost: "競り負け",
    tie: "同率で相打ち",
    captured: "獲得！",
    defended: "守った！",
  }[result.status];
}

export const rateText = ({ votes, answered }: TeamResult) =>
  `${answered}人中${votes}人（${Math.round((votes / answered) * 100)}%）`;

export function Board({ view, picked, onPick, disabled }: {
  view: PublicView; picked?: number | null; onPick?: (panel: number) => void; disabled?: boolean;
}) {
  const changed = view.phase === "reveal" ? (view.round?.result?.changed ?? []) : [];
  return (
    <div className="board">
      {view.words.map((word, panel) => {
        const owner = view.owners[panel];
        const className = `cell ${owner === null ? "" : `owned t${owner}`} ${picked === panel ? "picked" : ""} ${changed.includes(panel) ? "changed" : ""}`;
        const body = (
          <>
            <span>{word}</span>
            {owner !== null && <small>{TEAMS[owner].mark}{TEAMS[owner].name}</small>}
          </>
        );
        return onPick ? (
          <button key={panel} className={className} aria-pressed={picked === panel} disabled={disabled} onClick={() => onPick(panel)}>
            {body}
          </button>
        ) : (
          <div key={panel} className={className}>{body}</div>
        );
      })}
    </div>
  );
}

export function CodeForm({ path, label }: { path: string; label: string }) {
  const [value, setValue] = useState("");
  const code = normalizeCode(value);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.length === CODE_LENGTH) navigate(`${path}?room=${encodeURIComponent(code)}`);
      }}
    >
      <label className="font-bold">
        部屋コード（{CODE_LENGTH}文字）
        <input className="field uppercase" value={value} maxLength={8} autoComplete="off" onChange={(e) => setValue(e.target.value)} />
      </label>
      <button className="btn btn-main" disabled={code.length !== CODE_LENGTH}>{label}</button>
    </form>
  );
}

export function RoomGate({ path, code, status }: { path: string; code: string; status: RoomStatus }) {
  const missing = !code || status === "not_found";
  const waiting = useWaitingText();
  return (
    <main className="mx-auto grid max-w-md gap-4 p-4 pt-16">
      <h1 className="text-2xl">
        {missing ? waiting ?? (code ? "部屋が見つかりません" : "部屋コードを入力してください")
          : status === "not_host" ? "この端末では司会者の操作はできません" : "接続中…"}
      </h1>
      {missing && <CodeForm path={path} label="入る" />}
      {status === "not_host" && <p>部屋を作ったときと同じ端末・同じブラウザで開いてください。</p>}
      <Link href="/" className="underline">最初の画面へ</Link>
    </main>
  );
}

export function OfflineBar({ online }: { online: boolean }) {
  const waiting = useWaitingText();
  if (online) return null;
  return <p className="offline" role="status">{waiting ?? "通信が切れました。再接続しています…"}</p>;
}
