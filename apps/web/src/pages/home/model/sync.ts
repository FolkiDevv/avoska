import { useEffect, useState, useSyncExternalStore } from "react";
import { useHome } from "./home-context";

export type SyncStatus = "loading" | "sending" | "photos" | "done" | "lost";

/** Most edits get to the server sooner, and a word about each of them would only blink. */
const DELAY = 600;
/** A word that has appeared stays long enough to be read. */
const HOLD = 900;

/** What goes on between this phone and the server right now. */
export function useSync() {
  const { client } = useHome();
  const { connection, syncedAt, unsent } = useSyncExternalStore(
    client.subscribe,
    () => client.state,
  );
  const photos = useSyncExternalStore(client.photos.subscribe, () => client.photos.unsent);
  let status: SyncStatus = "done";
  if (connection === "lost") status = "lost";
  // Photos go after the list.
  else if (connection === "connecting") status = unsent > 0 ? "sending" : "loading";
  else if (photos > 0) status = "photos";
  else if (unsent > 0) status = "sending";
  return { status, isFresh: connection === "synced", syncedAt, unsent, photos };
}

/** The same status without blinking. */
export function useCalmStatus(status: SyncStatus): SyncStatus {
  const [shown, show] = useState(() => ({ status, since: performance.now() }));
  const isDone = status === "done" || status === "lost";
  const isShownDone = shown.status === "done" || shown.status === "lost";
  useEffect(() => {
    if (status === shown.status) return;
    let wait = 0;
    if (isDone && !isShownDone) wait = shown.since + HOLD - performance.now();
    // An old list is worth a word at once.
    else if (shown.status === "done" && status !== "loading") wait = DELAY;
    const timer = setTimeout(() => show({ status, since: performance.now() }), Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [status, shown, isDone, isShownDone]);
  return shown.status;
}
