import { normalizeCode } from "party-kit/shared";
import { PlayerScreen } from "./PlayerScreen";

export default async function Page({ searchParams }: { searchParams: Promise<{ room?: string | string[] }> }) {
  const code = normalizeCode((await searchParams).room);
  return <PlayerScreen key={code} code={code} />;
}
