import { normalizeCode } from "party-kit/shared";
import { ProjectorScreen } from "./ProjectorScreen";

export default async function Page({ searchParams }: { searchParams: Promise<{ room?: string | string[] }> }) {
  const code = normalizeCode((await searchParams).room);
  return <ProjectorScreen key={code} code={code} />;
}
