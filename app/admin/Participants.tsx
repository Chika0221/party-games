"use client";

import { useState } from "react";
import { Check } from "@/app/components/Marks";
import { MAX_PLAYERS, NAME_MAX } from "@/shared/constants.mjs";
import type { HostPlayer, HostView } from "@/shared/types";
import { ConfirmButton } from "./ConfirmButton";
import type { Act } from "./HostScreen";

export function Participants({ view, act }: { view: HostView; act: Act }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const offline = view.players.filter((player) => !player.connected).length;
  return (
    <aside className="people">
      <h2>
        参加者 <b>{view.playerCount}</b>人<small> / 最大{MAX_PLAYERS}人</small>
      </h2>
      {offline > 0 && <p className="people-offline">切断中 {offline}人（得点は残っています）</p>}
      {view.players.length === 0 && <p>まだ誰もいません</p>}
      <ul>
        {view.players.map((player) => (
          <li key={player.id} data-offline={!player.connected}>
            {editingId === player.id ? (
              <EditPlayer player={player} act={act} onClose={() => setEditingId(null)} />
            ) : (
              <>
                <span className="people-name">{player.name}</span>
                {!player.connected && <span className="people-tag">切断中</span>}
                {view.phase === "answering" && (
                  <span className="people-tag" data-ok={player.answered}>
                    {player.answered ? <><Check /> 回答済み</> : "未回答"}
                  </span>
                )}
                {player.score !== null && <span className="people-score">{player.score}点</span>}
                <button className="people-edit" onClick={() => setEditingId(player.id)} aria-label={`${player.name}さんを編集`}>
                  編集
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function EditPlayer({ player, act, onClose }: { player: HostPlayer; act: Act; onClose: () => void }) {
  const [name, setName] = useState(player.name);
  return (
    <form
      className="people-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const reply = await act({ type: "rename_player", playerId: player.id, name });
        if (reply.ok) onClose();
      }}
    >
      <input
        className="field"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={NAME_MAX * 2}
        aria-label="新しい名前"
        autoFocus
      />
      <button className="btn btn-ink">名前を変更</button>
      <ConfirmButton
        label="削除"
        confirmLabel="得点ごと削除する"
        onConfirm={() => act({ type: "remove_player", playerId: player.id })}
      />
      <button type="button" className="btn btn-line" onClick={onClose}>
        閉じる
      </button>
    </form>
  );
}
