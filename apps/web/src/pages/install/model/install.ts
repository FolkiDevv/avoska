import { useSyncExternalStore } from "react";

/** The event of Chromium that lets a page install its app. The types of the DOM do not have it. */
type InstallPrompt = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };

type InstallState = {
  /** The app runs among other tabs of a browser, not in a window of its own. */
  isTab: boolean;
  /** The person has neither installed the app nor chosen the browser yet. */
  isOpen: boolean;
  isInstalled: boolean;
  /** Works once. After a refusal the browser brings a new one. */
  prompt: InstallPrompt | undefined;
};

/** How the app gets installed here: the browser helps, Safari leaves it to the person, or no way. */
export type Browser = "chromium" | "safari" | "other";

const ANSWERED = "avoska-install-answered";

const tab = matchMedia("(display-mode: browser)");
const listeners = new Set<() => void>();

let state: InstallState = {
  isTab: tab.matches,
  // Without a network nothing can be installed, and the list is needed right now.
  isOpen: navigator.onLine && !isAnswered(),
  isInstalled: false,
  prompt: undefined,
};

// The events may come before the first render, so they are caught from the very start.
window.addEventListener("beforeinstallprompt", (event) => {
  // The page of the app offers it instead of the browser.
  event.preventDefault();
  set({ prompt: event as InstallPrompt });
});
window.addEventListener("appinstalled", installed);
// On a computer the tab itself becomes the window of the installed app.
tab.addEventListener("change", () => set({ isTab: tab.matches }));

function set(change: Partial<InstallState>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useInstallOffer = (): InstallState => useSyncExternalStore(subscribe, () => state);

export async function install() {
  const { prompt } = state;
  if (!prompt) return;
  set({ prompt: undefined });
  const { outcome } = await prompt.prompt();
  if (outcome === "accepted") installed();
}

function installed() {
  set({ isInstalled: true, prompt: undefined });
  remember();
}

export const openInstall = () => set({ isOpen: true });

export function stayInBrowser() {
  set({ isOpen: false });
  remember();
}

function remember() {
  try {
    localStorage.setItem(ANSWERED, "yes");
  } catch {
    // The browser keeps nothing for this site, so the page comes again the next time.
  }
}

function isAnswered(): boolean {
  try {
    return localStorage.getItem(ANSWERED) !== null;
  } catch {
    return false;
  }
}

export const isAndroid = /Android/.test(navigator.userAgent);

/** An iPad introduces itself as a Mac, only with a touch screen. */
export const isApplePhone =
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Other browsers of an iPhone and pages inside messengers add their names or leave Safari's out. */
const SAFARI = /\(KHTML, like Gecko\) Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/;
/** A page inside another app on Android. */
const WEB_VIEW = /; wv\)/;

export function browser(): Browser {
  const { userAgent } = navigator;
  if (isApplePhone) return SAFARI.test(userAgent) ? "safari" : "other";
  const canAsk = "onbeforeinstallprompt" in window && !WEB_VIEW.test(userAgent);
  return canAsk ? "chromium" : "other";
}
