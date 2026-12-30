import { TEAM_NAMES } from "@/shared/constants.mjs";
import type { Team } from "@/shared/types";

/** 組の印。赤組は丸に「赤」、白組はひし形に「白」。色が見分けにくくても、形と文字で分かる。 */
export function TeamMark({ team }: { team: Team }) {
  return (
    <svg viewBox="0 0 48 48" className="team-mark" aria-hidden="true">
      {team === "red"
        ? <circle cx="24" cy="24" r="21" fill="#c4261d" stroke="#fff" strokeWidth="3" />
        : <path d="M24 1.5 46.5 24 24 46.5 1.5 24z" fill="#fff" stroke="#1b2a52" strokeWidth="3.5" strokeLinejoin="round" />}
      <text x="24" y="31.5" textAnchor="middle" fontSize="21" fontWeight="900" fill={team === "red" ? "#fff" : "#1b2a52"}>
        {TEAM_NAMES[team][0]}
      </text>
    </svg>
  );
}

export function TeamName({ team }: { team: Team }) {
  return <span className="team-name"><TeamMark team={team} />{TEAM_NAMES[team]}</span>;
}
