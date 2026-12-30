/** 種目の一覧。新しい種目は、ファイルを1つ作ってここに足す。サーバー側は server/events/index.mjs。 */
import type { EventId } from "@/shared/types";
import { hansha } from "./hansha";
import { iro } from "./iro";
import { kioku } from "./kioku";
import { pittari } from "./pittari";
import { renda } from "./renda";
import { suuji } from "./suuji";
import type { EventScreen } from "./types";

const EVENTS: { [K in EventId]: EventScreen<K> } = { pittari, hansha, iro, suuji, kioku, renda };

export const EVENT_IDS = Object.keys(EVENTS) as EventId[];

/** 問題と記録の形は種目ごとに違うが、サーバーが同じ種目のものだけを組にして送る。 */
export const screenOf = (id: EventId) => EVENTS[id] as unknown as EventScreen<EventId>;

export function textOf({ id, shade }: { id: EventId; shade: boolean }) {
  const screen = screenOf(id);
  return (shade && screen.shade) || { title: screen.title, steps: screen.steps };
}
