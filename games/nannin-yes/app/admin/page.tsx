import { normalizeCode } from "@/shared/constants.mjs";
import { HostScreen } from "./HostScreen";

export default async function Page({ searchParams }: { searchParams: Promise<{ room?: string | string[] }> }) {
  const code = normalizeCode((await searchParams).room);
  return <HostScreen key={code} code={code} />;
}
