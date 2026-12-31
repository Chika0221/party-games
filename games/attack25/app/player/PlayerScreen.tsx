import { useState } from "react";
import { rememberedName } from "party-kit/client";
import { BuzzerScreen } from "../components/player/BuzzerScreen";
import { JoinScreen } from "../components/player/JoinScreen";
import { RoomGate } from "../components/RoomGate";
import { useRoom } from "../lib/party";
import { NAME_MAX } from "../../shared/rules.mjs";

export function PlayerScreen({ code }: { code: string }) {
  const [name, setName] = useState(() => rememberedName(NAME_MAX));
  const [notice, setNotice] = useState("");
  const [seated, setSeated] = useState(false);
  const { status, online, view, act } = useRoom("player", code);

  // 自分で退出したときは、すぐ後に案内を消す
  const me = view?.me ?? null;
  if (view && Boolean(me) !== seated) {
    setSeated(Boolean(me));
    setNotice(me ? "" : "退出になりました。ゲームがリセットされたか、席がほかの人に移っています。");
  }

  if (status !== "ready" || !view) return <RoomGate path="/player" code={code} status={status} />;

  const joinGame = async () => {
    if (!name.trim()) return;
    const reply = await act("join", { name });
    if (!reply.ok) setNotice(reply.message);
  };

  const leaveGame = async () => {
    if (!confirm("本当に退出しますか？")) return;
    const reply = await act("leave");
    if (reply.ok) {
      setName("");
      setNotice("");
    }
  };

  if (!me) {
    return <JoinScreen name={name} setName={setName} joinGame={joinGame} connected={online} notice={notice} />;
  }

  return (
    <BuzzerScreen
      name={me.name}
      myColor={me.color}
      panelCount={view.board.filter((c) => c === me.color).length}
      online={online}
      lockedOut={view.players.find((p) => p.id === me.id)?.lockedOut ?? false}
      format={view.format}
      buzzed={view.buzzed}
      isMine={view.buzzed?.id === me.id}
      handleBuzz={() => void act("buzz")}
      leaveGame={leaveGame}
    />
  );
}
