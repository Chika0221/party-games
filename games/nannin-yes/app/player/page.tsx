import { normalizeCode } from "@/shared/constants.mjs";
import { PlayerScreen } from "./PlayerScreen";

export default async function Page({ searchParams }: { searchParams: Promise<{ room?: string | string[] }> }) {
  const code = normalizeCode((await searchParams).room);
  return <PlayerScreen key={code} code={code} />;
}
