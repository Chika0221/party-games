import { useRef } from "react";
import { REDUCED, useFrame } from "@/app/lib/clock";
import { TEAMS } from "@/shared/constants.mjs";
import type { Leg, PerTeam, Team } from "@/shared/types";

/** 1組に描く人数の上限。 */
const MAX_DRAWN = 10;
/** 中央から勝ちの線まで。 */
const REACH = 160;
const GROUND = 640;
const HAIR = ["#2b2220", "#4a3024", "#1f1f28", "#5d3a22"];

/** 右を向いて、うしろに体を預けて引く人。足もとが原点。 */
function Puller({ team, index, cheer }: { team: Team; index: number; cheer: boolean }) {
  const ink = "#1b2a52";
  const shirt = team === "red" ? "#c4261d" : "#fff";
  return (
    <g className="puller" style={{ animationDelay: `${(index % 4) * 90}ms` }}>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-3-34 6-17 17-1M-5-34-9-16-15-1" stroke={ink} strokeWidth="10" />
        <path d="M13-6 17-1M-13-6-15-1" stroke="#f1c7a0" strokeWidth="8" />
        <path d="M14 0h12M-18 0h12" stroke={ink} strokeWidth="6" />
      </g>
      <rect x="-14" y="-66" width="25" height="36" rx="9" fill={shirt} stroke={ink} strokeWidth="2.5" />
      <path d={cheer ? "M-7-58-20-84M6-58 20-84" : "M-4-55 12-44 32-47M4-56 16-50 40-47"} fill="none" stroke="#f1c7a0" strokeWidth="7" strokeLinecap="round" />
      <circle cx="0" cy="-82" r="16" fill="#f1c7a0" stroke={ink} strokeWidth="2" />
      <path d="M-15-80A16 16 0 0 1-3-97L-9-76z" fill={HAIR[index % HAIR.length]} />
      {/* 帽子。赤組は丸い帽子、白組ははちまき。 */}
      {team === "red"
        ? <path d="M-17-85A17 17 0 0 1 16-88L25-85z" fill="#c4261d" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        : <path d="M-16-89 16-91 15-83-16-81zM-16-86-28-92-25-83-29-77z" fill="#fff" stroke={ink} strokeWidth="2" strokeLinejoin="round" />}
      <path d={cheer ? "M4-81q2-3 4 0M10-81q2-3 4 0" : "M4-80h4M10-80h4"} stroke={ink} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d={cheer ? "M5-74q4 6 8 0z" : "M6-72q3-3 6 0"} stroke={ink} strokeWidth="2" fill={cheer ? "#fff" : "none"} strokeLinecap="round" />
    </g>
  );
}

/**
 * 運動場、2組の人、綱。印の位置はとびとびに届くので、間を滑らかにつなぐ。
 * 引き合っていないときは leg を渡さない。
 */
export function Field({ counts, leg, elapsed, pos = 0, winner = null }: {
  counts: PerTeam<number>; leg?: Leg; elapsed?: () => number; pos?: number; winner?: Team | null;
}) {
  const rope = useRef<SVGGElement>(null);
  const sides = useRef<Record<Team, SVGGElement | null>>({ red: null, white: null });
  const shown = useRef({ at: 0, pos: leg?.pos ?? pos, speed: 0 });
  const target = leg?.pos ?? pos;
  const drawn = { red: Math.min(MAX_DRAWN, counts.red), white: Math.min(MAX_DRAWN, counts.white) };
  const most = Math.max(drawn.red, drawn.white, 1);
  const scale = most <= 3 ? 1.45 : most <= 6 ? 1.35 : 1.12;
  const gap = Math.min(105, 340 / Math.max(1, most - 1));
  const first = 120;

  useFrame((now) => {
    const last = shown.current;
    const dt = Math.min(100, now - last.at || 16);
    const next = last.pos + (target - last.pos) * (1 - Math.exp(-dt / 220));
    const speed = last.speed + ((next - last.pos) / dt - last.speed) * (1 - Math.exp(-dt / 250));
    shown.current = { at: now, pos: next, speed };
    if (rope.current) rope.current.style.transform = `translateX(${-next * REACH}px)`;

    const t = elapsed?.() ?? -Infinity;
    const pulling = t >= 0 && leg !== undefined && t < leg.duration;
    const beat = pulling && !REDUCED.matches ? leg.beats.find((at) => t >= at - 80 && t < at + 700) : undefined;
    const heave = beat === undefined ? 0 : 9 * Math.exp(-Math.max(0, t - beat) / 260);
    for (const team of TEAMS) {
      // 引いている組はうしろへ倒れ、引かれている組は前へ起こされる。
      const drive = Math.max(-1, Math.min(1, (team === "red" ? speed : -speed) * 9000));
      const lean = leg ? (pulling ? 15 : 8) + drive * 12 + heave : 0;
      sides.current[team]?.style.setProperty("--lean", `${-lean}deg`);
    }
  });

  return (
    <svg className="arena" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <g stroke="#fff" strokeLinecap="round">
        <path d="M640 598v114" strokeWidth="9" />
        <path d={`M${640 - REACH} 600v84M${640 + REACH} 600v84`} strokeWidth="6" strokeDasharray="14 12" />
      </g>
      <g className="arena-line">
        <text x={640 - REACH} y="710" textAnchor="middle">赤の線</text>
        <text x={640 + REACH} y="710" textAnchor="middle">白の線</text>
      </g>
      <g ref={rope}>
        {!winner && (
          <>
            <path d={`M20 ${GROUND - 47 * scale}H1260`} stroke="#7a4d1d" strokeWidth="13" strokeLinecap="round" />
            <path d={`M20 ${GROUND - 47 * scale}H1260`} stroke="#e2b46a" strokeWidth="8" strokeDasharray="13 5" />
          </>
        )}
        {TEAMS.map((team) => (
          <g key={team} ref={(element) => { sides.current[team] = element; }} className="side" data-state={winner ? (winner === team ? "won" : "lost") : "pull"}>
            {Array.from({ length: drawn[team] }, (_, i) => {
              const x = 640 + (team === "red" ? -1 : 1) * (first + i * gap);
              return (
                <g key={i} transform={`translate(${x} ${GROUND + (i % 2) * 12}) scale(${team === "red" ? scale : -scale} ${scale})`}>
                  <ellipse cx="0" cy="3" rx="26" ry="5" fill="#000" opacity="0.16" />
                  <Puller team={team} index={i} cheer={winner === team} />
                </g>
              );
            })}
          </g>
        ))}
        {!winner && (
          <g transform={`translate(640 ${GROUND - 47 * scale})`}>
            <path d="M-13-13H13V52L0 40-13 52z" fill="#ffcf33" stroke="#1b2a52" strokeWidth="4" strokeLinejoin="round" />
          </g>
        )}
      </g>
    </svg>
  );
}
