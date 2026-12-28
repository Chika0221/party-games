"use client";

import { useState } from "react";
import { Ruby } from "@/app/components/Ruby";
import { TOPIC_MAX, TOPIC_RAW_MAX } from "@/shared/constants.mjs";
import { stripRuby } from "@/shared/ruby.mjs";
import { pickUnusedTopic } from "@/shared/topics.mjs";
import type { HostView } from "@/shared/types";
import type { Act } from "./HostScreen";

export function TopicPicker({ view, act, busy }: { view: HostView; act: Act; busy: boolean }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { topics } = view;
  const selected = topics.find((topic) => topic.id === selectedId);
  const unused = topics.filter((topic) => !topic.used).length;
  const isFinal = view.roundsCompleted + 1 === view.totalRounds;

  return (
    <section className="picker">
      <div className="picker-head">
        <h2>
          第{view.roundsCompleted + 1}問のお題
          {isFinal && <strong className="final-flag">最終問題 得点2倍</strong>}
        </h2>
        <button
          className="btn btn-ink"
          disabled={unused === 0}
          onClick={() => setSelectedId(pickUnusedTopic(topics, selectedId)?.id ?? null)}
        >
          ランダムに選ぶ
        </button>
      </div>
      {unused === 0 && <p>未使用のお題がありません</p>}

      <div className="picked" data-empty={!selected}>
        <p key={selectedId}>{selected ? <Ruby text={selected.text} /> : "お題が未選択です"}</p>
        <button
          className="btn btn-main btn-big"
          disabled={!selected || busy || view.playerCount === 0}
          onClick={() => act({ type: "start_topic", topicId: selectedId })}
        >
          {view.playerCount === 0 ? "参加者を待っています" : "このお題を出す"}
        </button>
      </div>

      <AddTopic act={act} onAdded={setSelectedId} />

      <h3>
        お題の一覧<small> 未使用 {unused} / {topics.length}</small>
      </h3>
      <ul className="topic-list">
        {topics.map((topic) => (
          <li key={topic.id} data-used={topic.used}>
            <button aria-pressed={topic.id === selectedId} onClick={() => setSelectedId(topic.id)}>
              {topic.used && <span className="topic-tag">使用済み</span>}
              {topic.custom && <span className="topic-tag" data-custom>追加</span>}
              {stripRuby(topic.text)}
            </button>
            {topic.custom && (
              <button
                className="topic-remove"
                aria-label={`「${stripRuby(topic.text)}」を削除`}
                onClick={() => act({ type: "remove_topic", topicId: topic.id })}
              >
                削除
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddTopic({ act, onAdded }: { act: Act; onAdded: (id: string) => void }) {
  const [text, setText] = useState("");
  const length = [...stripRuby(text.trim())].length;
  return (
    <form
      className="add-topic"
      onSubmit={async (event) => {
        event.preventDefault();
        const reply = await act({ type: "add_topic", text });
        if (reply.ok) {
          setText("");
          if (reply.topicId) onAdded(reply.topicId);
        }
      }}
    >
      <label>
        <span className="field-label">
          お題を追加<small> {length} / {TOPIC_MAX}文字</small>
        </span>
        <input
          className="field"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={TOPIC_RAW_MAX}
          placeholder="朝食は、パンよりご飯派"
        />
      </label>
      <button className="btn btn-ink" disabled={length === 0 || length > TOPIC_MAX}>
        追加
      </button>
      <p className="add-hint">
        {text.trim() ? (
          <>
            表示例: <Ruby text={text.trim()} />
          </>
        ) : (
          "ふりがな（任意）: {漢字|かんじ}"
        )}
      </p>
    </form>
  );
}
