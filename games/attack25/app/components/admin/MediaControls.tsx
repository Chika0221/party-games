import React from "react";
import { COVER_COUNT, FORMATS, REVEAL_SECONDS } from "../../../shared/media.mjs";
import type { BoardScreen, Format, MediaState } from "../../../shared/types";

interface MediaControlsProps {
  format: Format;
  media: MediaState;
  /** 素材がサーバーに残っていない */
  missing: boolean;
  boards: BoardScreen[];
  send: (event: string, payload?: object) => void;
}

/** 大画面で起きている、司会者が対応すべきこと */
function findProblems(format: Format, missing: boolean, boards: BoardScreen[]): string[] {
  if (missing) {
    return ["サーバーが起動し直したため、この素材は消えています。続けて使うには、素材を追加し直してから選び、問題を表示し直してください。"];
  }
  if (boards.length === 0) return ["大画面が開かれていません。"];
  const problems = [];
  if (boards.some((b) => b.status === "error")) {
    problems.push("素材を読み込めない大画面があります。URLか素材を確認してください。");
  }
  if (format === "video" || format === "music") {
    const sound = boards.find((b) => b.sound);
    if (!sound) {
      problems.push("音を出す大画面がありません。大画面で「音を有効にする」を押してください。");
    } else if (sound.status === "blocked") {
      problems.push("ブラウザが再生を止めています。大画面で「音を有効にする」を押してください。");
    }
  }
  if (problems.length === 0 && boards.some((b) => b.status === "loading")) {
    problems.push("大画面で素材を読み込んでいます...");
  }
  return problems;
}

/** 出題中の隠し絵・映像・音楽を動かす */
export function MediaControls({ format, media, missing, boards, send }: MediaControlsProps) {
  const problems = findProblems(format, missing, boards);
  const isHidden = format === "hidden";
  const isClip = format === "video" || format === "music";
  const allOpen = isHidden && media.opened.length >= COVER_COUNT;
  const started = isHidden ? media.opened.length > 0 : media.position > 0;
  const button = "px-4 py-2 font-bold rounded disabled:opacity-40";

  return (
    <section aria-label="素材の操作" className="mb-6 p-4 bg-amber-50 border border-amber-300 rounded">
      <p className="mb-2 font-bold">
        {FORMATS[format].label}
        {isHidden && `（${media.opened.length}/${COVER_COUNT}枚が開いています）`}
        {(isHidden || isClip) && (media.running ? "：動作中" : "：停止中")}
      </p>
      {problems.length > 0 && (
        <p role="alert" className="mb-2 font-bold text-red-700 whitespace-pre-line">{problems.join("\n")}</p>
      )}
      {(isHidden || isClip) && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => send(media.running ? "pauseMedia" : "playMedia")}
            disabled={allOpen}
            className={`${button} bg-crimson text-white hover:bg-team-red`}
          >
            {media.running ? "一時停止" : isClip ? "再生" : started ? "再開" : "開始"}
          </button>
          <button
            onClick={() => send("seekMedia", { position: 0 })}
            className={`${button} bg-stone-600 text-white hover:bg-stone-700`}
          >
            {isHidden ? "最初から隠す" : "頭出し"}
          </button>
          {isClip && (
            <>
              <button onClick={() => send("seekMedia", { delta: -5 })} className={`${button} bg-stone-200 hover:bg-stone-300`}>
                5秒戻す
              </button>
              <button onClick={() => send("seekMedia", { delta: 5 })} className={`${button} bg-stone-200 hover:bg-stone-300`}>
                5秒進める
              </button>
            </>
          )}
          {isHidden && (
            <>
              <button
                onClick={() => send("revealAll")}
                disabled={allOpen}
                className={`${button} bg-stone-600 text-white hover:bg-stone-700`}
              >
                全部開ける
              </button>
              <label className="flex items-center gap-2 text-sm font-bold">
                間隔
                <select
                  value={media.revealSeconds}
                  onChange={(e) => send("setRevealSeconds", { seconds: Number(e.target.value) })}
                  className="border border-stone-300 rounded p-2 bg-white"
                >
                  {REVEAL_SECONDS.map((s) => <option key={s} value={s}>{s}秒</option>)}
                </select>
              </label>
            </>
          )}
        </div>
      )}
    </section>
  );
}
