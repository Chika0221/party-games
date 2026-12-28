"use client";

import { useEffect, useState, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { io, Socket } from "socket.io-client";
import type { GameState } from "../types";
import { CheckCircle2, ChevronRight, Send, User, Smartphone } from "lucide-react";

// iOS 13 以降だけにある、傾きセンサーの許可を求める関数
type OrientationPermission = { requestPermission?: () => Promise<PermissionState> };

function PlayerContent() {
  const searchParams = useSearchParams();
  const room = searchParams.get("room") || "default";
  const name = searchParams.get("name") || "Player";
  
  const [socket, setSocket] = useState<Socket | null>(null);
  const [answer, setAnswer] = useState("");
  const [gameState, setGameState] = useState<GameState | null>(null);

  // Device Orientation and Wake Lock states
  const [isFaceDown, setIsFaceDown] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    // Check if device orientation requires explicit permission (iOS 13+)
    if (typeof window !== 'undefined' && typeof (DeviceOrientationEvent as unknown as OrientationPermission)?.requestPermission === 'function') {
      setNeedsPermission(true);
    } else {
      // For Android and older iOS, it's generally granted without request
      setPermissionGranted(true);
    }
  }, []);

  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch (err) {
      console.error('Wake Lock error:', err);
    }
  };

  const requestAccess = async () => {
    try {
      const orientation = DeviceOrientationEvent as unknown as OrientationPermission;
      if (typeof orientation?.requestPermission === 'function') {
        const permission = await orientation.requestPermission();
        if (permission === 'granted') {
          setPermissionGranted(true);
        }
      } else {
        setPermissionGranted(true);
      }
      await requestWakeLock();
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && permissionGranted) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [permissionGranted]);

  useEffect(() => {
    if (!permissionGranted) return;

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const { beta } = event;
      // beta ranges from -180 to 180. Around 180 or -180 means the screen is facing down.
      if (beta !== null) {
        if (beta > 135 || beta < -135) {
          setIsFaceDown(true);
        } else {
          setIsFaceDown(false);
        }
      }
    };

    window.addEventListener('deviceorientation', handleOrientation);
    // Request wake lock initially if permission is already granted (e.g. Android)
    if (permissionGranted && !needsPermission) {
      requestWakeLock();
    }

    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [permissionGranted, needsPermission]);

  useEffect(() => {
    const newSocket = io({ path: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/socket.io` });
    setSocket(newSocket);

    newSocket.emit("join_room", { room_id: room, name, role: "player" });

    newSocket.on("room_state", (state) => {
      setGameState(state);
    });

    return () => {
      newSocket.disconnect();
    };
  }, [room, name]);

  const me = gameState?.players?.find((p) => p.id === socket?.id);

  // Auto-submit answer when the device is face down
  useEffect(() => {
    if (isFaceDown && me?.status === 'thinking' && answer.trim() && socket) {
      socket.emit("submit_answer", { room_id: room, answer });
    }
  }, [isFaceDown, me?.status, answer, socket, room]);

  const handleSubmit = () => {
    if (socket && answer.trim()) {
      socket.emit("submit_answer", { room_id: room, answer });
    }
  };

  const handleOpen = () => {
    if (socket) {
      socket.emit("open_answer", { room_id: room });
    }
  };

  if (!gameState || !me) {
    return (
      <div className="flex-1 flex items-center justify-center font-anton text-4xl">
        LOADING...
      </div>
    );
  }

  const topicLetter = gameState.current_topic ? gameState.current_topic.charAt(0) : "?";

  return (
    <>
      {/* Black overlay when face down to hide the card and save battery while wake lock is active */}
      {isFaceDown && (
        <div className="fixed inset-0 bg-black z-50 flex items-center justify-center">
          {/* Empty black screen */}
        </div>
      )}

      {/* Permission overlay for iOS */}
      {needsPermission && !permissionGranted && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40 flex items-center justify-center p-6 flex-col gap-6">
          <div className="bg-surface p-8 rounded-md brutal-border brutal-shadow flex flex-col items-center max-w-sm text-center">
            <Smartphone className="w-16 h-16 mb-4 text-on-surface" />
            <h2 className="font-sans font-bold text-xl mb-2">デバイスの傾きセンサー</h2>
            <p className="font-sans text-sm text-on-surface-variant mb-6">
              スマホを伏せた時に画面を隠し、スリープを防ぐためにセンサーのアクセス許可が必要です。
            </p>
            <button
              onClick={requestAccess}
              className="w-full h-14 bg-primary-container brutal-border brutal-shadow-sm brutal-interactive flex items-center justify-center rounded-md"
            >
              <span className="font-sans font-bold text-lg text-on-primary-container">許可する</span>
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 flex flex-col bg-background p-5 gap-6 pb-32">
        {/* Game Status Header */}
        <header className="flex justify-between items-end pt-4">
          <div className="flex flex-col">
            <span className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-tighter mb-2">CURRENT THEME LETTER</span>
            <div className="w-24 h-24 bg-primary-container brutal-border brutal-shadow-sm flex items-center justify-center rounded-md">
              <span className="font-anton text-5xl text-on-primary-container">{topicLetter}</span>
            </div>
          </div>

          <div className="flex flex-col items-end">
            <span className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-tighter mb-2">STATUS</span>
            <div className="bg-surface brutal-border brutal-shadow-sm px-4 py-2 flex items-center gap-2 rounded-md">
              {me.status === 'thinking' && <span className="w-4 h-4 rounded-full bg-secondary-container" />}
              {me.status === 'answered' && <CheckCircle2 className="w-5 h-5 text-primary" />}
              {me.status === 'opened' && <CheckCircle2 className="w-5 h-5 text-secondary-container" />}
              <span className="font-space-grotesk font-bold text-on-background">
                {me.status === 'thinking' ? 'THINKING' : me.status === 'answered' ? 'HIDDEN' : 'OPENED'}
              </span>
            </div>
          </div>
        </header>

        {/* Question Card */}
        <section className="bg-surface brutal-border brutal-shadow p-4 flex flex-col gap-1 rounded-md relative overflow-hidden">
          <span className="font-space-grotesk font-bold text-secondary text-sm">CURRENT QUESTION</span>
          <h2 className="font-sans text-2xl font-medium leading-tight">
            {gameState.current_topic || "お題を待っています..."}
          </h2>
          {/* Background icon decoration */}
          <div className="absolute right-[-20px] top-4 opacity-10">
            <User className="w-24 h-24 text-on-background" />
          </div>
        </section>

        {/* Input Field */}
        {me.status === 'thinking' && (
          <section className="flex flex-col gap-2 mt-4 flex-1">
            <span className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-widest">YOUR ANSWER</span>
            <textarea 
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              className="w-full flex-1 min-h-[200px] bg-white brutal-border brutal-shadow p-6 font-anton text-3xl outline-none resize-none rounded-md focus:brutal-shadow-sm transition-shadow"
              placeholder="TYPE HERE..."
            />
          </section>
        )}
        
        {me.status !== 'thinking' && (
          <section className="flex flex-col gap-2 mt-4 flex-1">
            <span className="font-space-grotesk font-bold text-on-surface-variant text-sm tracking-widest">YOUR ANSWER</span>
            <div className="w-full flex-1 min-h-[200px] bg-white brutal-border brutal-shadow p-6 flex items-center justify-center rounded-md">
               <span className="font-anton text-4xl text-center break-all">{me.answer}</span>
            </div>
          </section>
        )}

        {/* Action Button */}
        <div className="fixed bottom-0 left-0 right-0 p-5 bg-background border-t-4 border-on-background z-10 flex flex-col gap-2 pb-8">
          {me.status === 'thinking' ? (
            <button 
              onClick={handleSubmit}
              disabled={!answer.trim()}
              className="w-full h-20 bg-primary-container brutal-border brutal-shadow brutal-interactive flex items-center justify-center gap-4 rounded-md disabled:opacity-50 disabled:pointer-events-none"
            >
              <span className="font-sans font-bold text-2xl text-on-primary-container">SUBMIT</span>
              <Send className="w-6 h-6" />
            </button>
          ) : me.status === 'answered' ? (
            <button 
              onClick={handleOpen}
              className="w-full h-20 bg-secondary-container brutal-border brutal-shadow brutal-interactive flex items-center justify-center gap-4 rounded-md"
            >
              <span className="font-sans font-bold text-2xl text-on-secondary-container">OPEN</span>
              <ChevronRight className="w-8 h-8 text-on-secondary-container" />
            </button>
          ) : (
            <button 
              disabled
              className="w-full h-20 bg-surface-variant brutal-border brutal-shadow flex items-center justify-center gap-4 rounded-md opacity-70"
            >
              <span className="font-sans font-bold text-2xl text-on-surface-variant">OPENED</span>
            </button>
          )}
          {me.status === 'answered' && (
            <span className="text-center font-space-grotesk font-bold text-on-surface-variant text-sm opacity-60">
              TAP TO SHOW YOUR ANSWER TO THE ROOM
            </span>
          )}
        </div>
      </main>
    </>
  );
}

export default function PlayerPage() {
  return (
    <Suspense fallback={
      <div className="flex-1 flex items-center justify-center font-anton text-4xl">
        LOADING...
      </div>
    }>
      <PlayerContent />
    </Suspense>
  );
}
