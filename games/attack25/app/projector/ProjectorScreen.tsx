import { playerUrl, Qr, withBase } from "party-kit/client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { PLAYER_COLORS } from "../../shared/rules.mjs";
import type { MediaStatus } from "../../shared/types";
import { Board } from "../components/Board";
import { EffectOverlay, type BoardEffect } from "../components/EffectOverlay";
import { Header } from "../components/Header";
import { MediaPanel } from "../components/MediaPanel";
import { QuestionBox } from "../components/QuestionBox";
import { RoomGate } from "../components/RoomGate";
import { Seats } from "../components/Seats";
import { COLOR_SOUNDS } from "../lib/colors";
import { useRoom } from "../lib/party";
import "../stage.css";

const EFFECT_MS = 2500;

export function ProjectorScreen({ code }: { code: string }) {
  const [effect, setEffect] = useState<BoardEffect | null>(null);
  const effectTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showEffect = (next: BoardEffect) => {
    clearTimeout(effectTimer.current);
    setEffect(next);
    effectTimer.current = setTimeout(() => setEffect(null), EFFECT_MS);
  };
  useEffect(() => () => clearTimeout(effectTimer.current), []);

  const clip = useRef<HTMLVideoElement>(null);
  // このページで一度でも音を有効にしたか。再接続した時に、音の担当へ戻るために使う
  const soundEnabled = useRef(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  /** 最後に知らせた素材の状態。再接続した時に、もう一度知らせる */
  const report = useRef<{ seq: number; status: MediaStatus; duration?: number } | null>(null);

  const { status, online, view, act } = useRoom("projector", code, {
    onNotice: ({ type, payload }) => {
      if (type === "wrongAnswer") playSound("but.wav");
      if (type === "correctAnswer") showEffect({ kind: "correct", ...(payload as { name: string; color: number }) });
      if (type === "attackChance") showEffect({ kind: "attackChance" });
    },
  });

  const sound = view?.sound ?? null;
  // 音の担当が決まっていれば、その画面だけで鳴らす
  const playSound = (file: string) => {
    if (sound === "other") return;
    new Audio(withBase(`/audios/${file}`)).play().catch((e) => console.log("Audio play failed:", e));
  };

  // つなぎ直すと、サーバーからは新しい画面に見える
  const register = useEffectEvent(() => {
    if (soundEnabled.current) void act("enableSound");
    if (report.current) void act("mediaStatus", report.current);
  });
  useEffect(() => {
    if (online) register();
  }, [online]);

  // 最後に見た早押しの番号。null は、まだ状態を受け取っていないことを表す
  const lastBuzzSeq = useRef<number | null>(null);
  const buzzed = view?.buzzed ?? null;
  const loaded = view !== null;
  const onBuzz = useEffectEvent(() => {
    // 新たに早押しされた場合のみ音を鳴らす（画面を開いた時点の解答者では鳴らさない）
    if (buzzed && lastBuzzSeq.current !== null && buzzed.seq !== lastBuzzSeq.current) {
      playSound(`${COLOR_SOUNDS[buzzed.color]}.wav`);
    }
    lastBuzzSeq.current = buzzed?.seq ?? lastBuzzSeq.current ?? 0;
  });
  useEffect(() => {
    if (loaded) onBuzz();
  }, [loaded, buzzed?.seq]);

  if (status !== "ready" || !view) return <RoomGate path="/projector" code={code} status={status} />;

  const { media } = view;
  const enableSound = () => {
    soundEnabled.current = true;
    setSoundBlocked(false);
    void act("enableSound");
    // ブラウザが再生を認めるよう、クリックの処理の中でも再生を試みる
    const element = clip.current;
    if (element && media?.running) {
      element.muted = false;
      element.play().catch(() => setSoundBlocked(true));
    }
  };

  const ownsSound = sound === "self";
  const hasQuestion = Boolean(view.questionText);
  // 席が空いているか切断中の人がいて、盤面の横が空いている間だけ、参加用のQRを出す
  const inviting = !hasQuestion && view.players.filter((p) => p.connected).length < PLAYER_COLORS.length;

  return (
    <div className="studio w-full h-screen flex items-center justify-center overflow-hidden">
      <div className="stage">
        <Header
          code={code}
          online={online}
          buzzed={buzzed}
          attackPhase={view.attackPhase}
          format={view.format}
          soundButton={
            ownsSound && !soundBlocked ? null
            : sound === "other" ? "この画面で音を出す"
            : "音を有効にする"
          }
          enableSound={enableSound}
        />
        <Board board={view.board} erasedPanels={view.erasedPanels} aside={hasQuestion} />
        {inviting && (
          <aside className="invite">
            <p>スマホで参加</p>
            <Qr value={playerUrl(code)} className="invite-qr" />
            <p>部屋コード</p>
            <strong>{code}</strong>
          </aside>
        )}
        {hasQuestion && (
          <QuestionBox questionText={view.questionText} answerText={view.answerText} showAnswer={view.showAnswer}>
            {media && (
              <MediaPanel
                key={media.seq}
                format={view.format}
                media={media}
                muted={!ownsSound}
                clipRef={clip}
                onStatus={(status, duration) => {
                  if (ownsSound) setSoundBlocked(status === "blocked");
                  const known = report.current?.seq === media.seq ? report.current.duration : undefined;
                  report.current = { seq: media.seq, status, duration: duration ?? known };
                  void act("mediaStatus", report.current);
                }}
              />
            )}
          </QuestionBox>
        )}
        <Seats board={view.board} players={view.players} buzzed={buzzed} />
        {effect && <EffectOverlay effect={effect} />}
      </div>
    </div>
  );
}
