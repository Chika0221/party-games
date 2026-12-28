import React from "react";
import { FORMATS } from "../../shared/media.mjs";
import type { AttackPhase, BuzzedPlayer, Format } from "../../shared/types";
import { TEAM_CLASSES } from "../lib/colors";

interface HeaderProps {
  code: string;
  online: boolean;
  buzzed: BuzzedPlayer | null;
  attackPhase: AttackPhase;
  format: Format;
  /** 音の担当でない時だけ出すボタンの文言 */
  soundButton: string | null;
  enableSound: () => void;
}

export function Header({ code, online, buzzed, attackPhase, format, soundButton, enableSound }: HeaderProps) {
  return (
    <div className="stage-header">
      <div>
        <h1 className="stage-title">ATTACK 25</h1>
        <p className="stage-room">部屋 {code}</p>
      </div>
      {!online ? (
        <div className="stage-status is-idle" role="status">通信が切れました。再接続しています...</div>
      ) : buzzed ? (
        <div className={`stage-status ${TEAM_CLASSES[buzzed.color]}`}>
          {buzzed.name} {buzzed.correct ? "正解！" : "が解答中！"}
        </div>
      ) : (
        <div className="stage-status is-idle">
          {attackPhase === "erasing" ? "消すパネルを選択中..."
          : format !== "text" ? FORMATS[format].label
          : "問題読み上げ待機中..."}
        </div>
      )}
      <div className={`stage-corner ${soundButton && attackPhase !== "off" ? "is-crowded" : ""}`}>
        {attackPhase !== "off" && <div className="attack-label">アタックチャンス</div>}
        {soundButton && (
          <button onClick={enableSound} className="sound-button">
            {soundButton}
          </button>
        )}
      </div>
    </div>
  );
}
