import { createPartyClient } from "party-kit/client";
import type { Views } from "@/shared/types";

export const { createRoom, useRoom } = createPartyClient<Views>("saishou-no-kazu");
