import { useEffect, useSyncExternalStore } from "react";
import type { FamilyClient } from "@/entities/family";
import { HomePage } from "@/pages/home";
import { JoinPage } from "@/pages/join";
import { updateNow } from "./updates";

export function App({ client }: { client: FamilyClient }) {
  const state = useSyncExternalStore(client.subscribe, () => client.state);
  const { session, list, outdated } = state;
  useEffect(() => {
    if (outdated) void updateNow();
  }, [outdated]);
  if (session?.state === "active" && list) {
    return <HomePage client={client} list={list} session={session} />;
  }
  return <JoinPage client={client} state={state} />;
}
