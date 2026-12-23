import { type Author, DAY, type FamilyList, startOfDay } from "@avoska/domain";
import { createContext, use, useEffect, useState, useSyncExternalStore } from "react";
import type { ActiveSession, FamilyClient } from "@/entities/family";
import type { Screens } from "./screens";

type Home = { client: FamilyClient; list: FamilyList; session: ActiveSession; screens: Screens };

export const HomeContext = createContext<Home | null>(null);

export function useHome(): Home {
  const home = use(HomeContext);
  if (!home) throw new Error("This part works only inside the home page");
  return home;
}

/** The list, read again after every change. */
export function useList(): FamilyList {
  const { list } = useHome();
  useSyncExternalStore(list.subscribe, () => list.revision);
  return list;
}

export function useScreens(): Screens {
  return useHome().screens;
}

/** Signs an edit with the person and the moment. */
export function useAuthor(): () => Author {
  const { member } = useHome().session;
  return () => ({ member, now: Date.now() });
}

/** The head manages people. The server checks it again, this only hides what will not work. */
export function useIsHead(): boolean {
  const { family, member } = useHome().session;
  return family.head === member;
}

/** The start of the current day. It moves at midnight and when a phone wakes up on another day. */
export function useToday(): number {
  const [today, setToday] = useState(() => startOfDay(Date.now()));
  useEffect(() => {
    let timer = 0;
    const check = () => {
      clearTimeout(timer);
      const now = Date.now();
      setToday(startOfDay(now));
      timer = window.setTimeout(check, startOfDay(startOfDay(now) + 1.5 * DAY) - now + 1000);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return today;
}
