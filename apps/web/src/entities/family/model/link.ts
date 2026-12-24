import { SCHEMA_VERSION } from "@avoska/domain";
import { HocuspocusProvider } from "@hocuspocus/provider";
import type * as Y from "yjs";

type Events = {
  /** Both sides have everything now. */
  onSynced: () => void;
  onLost: () => void;
  /** People, devices or the invitation have changed. */
  onSession: () => void;
  /** Somebody has sent a photo. */
  onPhotos: () => void;
};

export type Link = {
  /** The changes come from the server, so it does not need them back. */
  isOrigin: (origin: unknown) => boolean;
  close: () => void;
};

/** Keeps the document the same as on the server while there is a network. */
export function link(family: string, document: Y.Doc, events: Events): Link {
  const url = new URL(`/api/sync?v=${SCHEMA_VERSION}`, location.href);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  const provider = new HocuspocusProvider({
    url: url.href,
    name: family,
    document,
    // The key of the device is in a cookie that this code cannot read.
    token: "cookie",
    maxDelay: 10_000,
    onUnsyncedChanges: ({ number }) => {
      if (number === 0) events.onSynced();
    },
    onAuthenticationFailed: events.onSession,
    onStateless: ({ payload }) => {
      if (payload === "photos") events.onPhotos();
      else events.onSession();
    },
    onDisconnect: events.onLost,
  });
  return { isOrigin: (origin) => origin === provider, close: () => provider.destroy() };
}
