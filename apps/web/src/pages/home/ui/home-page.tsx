import type { FamilyList } from "@avoska/domain";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import type { ActiveSession, FamilyClient } from "@/entities/family";
import { LineIcon } from "@/shared/ui/line-icon";
import "./home-parts.css";
import { personName } from "../lib/words";
import { HomeContext, useHome, useList, useScreens, useToday } from "../model/home-context";
import { Screens, useScreensState } from "../model/screens";
import { Avatar, avatarOf } from "./avatar/avatar";
import { Cart } from "./cart/cart";
import { Notes } from "./notes/notes";
import { SheetStack } from "./sheet/sheet-stack";
import { Shelf } from "./shelf/shelf";
import { SyncStatus } from "./sync/sync-status";
import { Toast } from "./toast/toast";
import "./home-page.css";

type Tab = "cart" | "shelf";
const TITLES: Record<Tab, string> = { cart: "Корзина", shelf: "Полка" };
const SHOWN_PEOPLE = 3;
/** The same width as in home-page.css: from it on, the cart and the shelf are side by side. */
const WIDE = "(min-width: 840px)";
/** Where the shortcuts of the app lead, the same as in manifest.webmanifest. */
const ADD = "#add";
const SHELF = "#shelf";

type Props = { client: FamilyClient; list: FamilyList; session: ActiveSession };

export function HomePage({ client, list, session }: Props) {
  const [screens] = useState(() => new Screens());
  const [tab, setTab] = useState<Tab>(() => (location.hash === SHELF ? "shelf" : "cart"));
  const home = useMemo(
    () => ({ client, list, session, screens }),
    [client, list, session, screens],
  );
  const cart = useRef<HTMLElement>(null);
  const shelf = useRef<HTMLElement>(null);
  useBackToCart(tab, setTab);
  useShortcuts(screens, setTab);
  const hasShelf = useShelfAfterCart(tab);

  const choose = (next: Tab) => {
    // A second tap on the open tab brings its beginning, as in native apps.
    const pane = next === "cart" ? cart : shelf;
    if (next === tab) pane.current?.scrollTo({ top: 0, behavior: "smooth" });
    setTab(next);
  };

  return (
    <HomeContext value={home}>
      <div className="home" data-tab={tab}>
        <header className="home-top">
          <div>
            <h1>{TITLES[tab]}</h1>
            <SyncStatus />
          </div>
          <People />
        </header>
        <Notes />
        <main className="home-panes">
          <section ref={cart} className="pane" data-pane="cart" aria-label={TITLES.cart}>
            <h2 className="pane-title">{TITLES.cart}</h2>
            <Cart />
          </section>
          <section ref={shelf} className="pane" data-pane="shelf" aria-label={TITLES.shelf}>
            <h2 className="pane-title">{TITLES.shelf}</h2>
            {hasShelf && <Shelf />}
          </section>
        </main>
        <Tabs tab={tab} onChoose={choose} />
        <PageToast />
      </div>
      <SheetStack />
    </HomeContext>
  );
}

/**
 * A phone starts with the cart, and the shelf is the heavier one, so it comes right after the first
 * frame of the cart. A tap on a button still wins over it, and the tab still opens in one frame.
 */
function useShelfAfterCart(tab: Tab): boolean {
  const [isWide] = useState(() => matchMedia(WIDE).matches);
  const [isReady, setReady] = useState(isWide);
  useEffect(() => {
    if (isReady) return;
    let timer = 0;
    // A timer from a frame runs after that frame is painted.
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => startTransition(() => setReady(true)));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [isReady]);
  return isReady || tab === "shelf";
}

/** The back gesture of Android first returns to the cart and only then leaves the app. */
function useBackToCart(tab: Tab, setTab: (tab: Tab) => void) {
  useEffect(() => {
    if (tab === "cart" || typeof CloseWatcher === "undefined") return;
    const watcher = new CloseWatcher();
    watcher.onclose = () => setTab("cart");
    return () => watcher.destroy();
  }, [tab, setTab]);
}

/**
 * A long press on the icon of the app offers to add a product or to open the shelf. The shortcut
 * starts the app at its address, and an app that is open already gets only the new part after "#".
 */
function useShortcuts(screens: Screens, setTab: (tab: Tab) => void) {
  useEffect(() => {
    const take = () => {
      if (location.hash === ADD) {
        const top = screens.state.sheets.at(-1);
        if (top?.view.type !== "add" || top.closing) screens.open({ type: "add" });
      } else if (location.hash === SHELF) {
        screens.closeAll();
        setTab("shelf");
      } else return;
      forgetShortcut();
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, [screens, setTab]);
}

/** Without this the back gesture would stop at the address of the shortcut on its way out. */
function forgetShortcut() {
  const index = "navigation" in window ? (navigation.currentEntry?.index ?? 0) : 0;
  const before = index > 0 ? navigation.entries()[index - 1] : undefined;
  if (before?.sameDocument && before.url === new URL("/", location.href).href) navigation.back();
  else history.replaceState(null, "", "/");
}

function People() {
  const list = useList();
  const { screens, session } = useHome();
  const members = new Set([session.member, ...session.devices.map(({ member }) => member)]);
  return (
    <button
      type="button"
      className="home-people"
      aria-label={`Семья и ваше имя: ${personName(list, session.member)}`}
      onClick={() => screens.open({ type: "family" })}
    >
      {[...members].slice(0, SHOWN_PEOPLE).map((member) => (
        <Avatar key={member} {...avatarOf(list, member)} />
      ))}
    </button>
  );
}

function Tabs({ tab, onChoose }: { tab: Tab; onChoose: (tab: Tab) => void }) {
  const list = useList();
  const today = useToday();
  const screens = useScreens();
  const count = list.cart().length + list.suggestions(today).length;
  const button = (name: Tab) => (
    <button type="button" aria-pressed={tab === name} onClick={() => onChoose(name)}>
      <span>
        <LineIcon name={name} />
        {name === "cart" && count > 0 && <em>{count}</em>}
      </span>
      {TITLES[name]}
    </button>
  );
  return (
    <nav className="home-tabs" aria-label="Разделы">
      {button("cart")}
      <button
        type="button"
        className="home-add"
        aria-label="Добавить в Корзину"
        onClick={() => screens.open({ type: "add" })}
      >
        <LineIcon name="plus" />
        <span className="home-add-label">Добавить</span>
      </button>
      {button("shelf")}
    </nav>
  );
}

function PageToast() {
  const { sheets } = useScreensState(useScreens());
  return sheets.every(({ closing }) => closing) ? <Toast /> : null;
}
