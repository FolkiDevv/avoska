import { useEffect, useSyncExternalStore } from "react";
import type { FamilyClient } from "@/entities/family";
import { HomePage } from "@/pages/home";
import { InstallPage, openInstall, useInstallOffer } from "@/pages/install";
import { JoinPage } from "@/pages/join";
import { updateNow } from "./updates";

export function App({ client }: { client: FamilyClient }) {
  const state = useSyncExternalStore(client.subscribe, () => client.state);
  const { session, list, outdated } = state;
  const { isTab, isOpen } = useInstallOffer();
  useEffect(() => {
    if (outdated) void updateNow();
  }, [outdated]);
  if (isTab && isOpen) return <InstallPage session={session} />;
  if (session?.state === "active" && list) {
    return <HomePage client={client} list={list} session={session} />;
  }
  return <JoinPage client={client} state={state} onInstall={isTab ? openInstall : undefined} />;
}
