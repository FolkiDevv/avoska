import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import type { Session } from "@/entities/family";
import { bagUrl } from "@/shared/ui/emoji";
import {
  browser,
  install,
  isAndroid,
  isApplePhone,
  stayInBrowser,
  useInstallOffer,
} from "../model/install";
import "./install-page.css";

/** Real screens of iOS 27 and Android 17 in public/install, 720 pixels wide, and their heights. */
const PICTURES = {
  "android-install": 385,
  "android-menu": 412,
  "ios-add": 484,
  "ios-home-screen": 388,
  "ios-menu": 143,
  "ios-more": 281,
  "ios-share": 318,
};

type Props = { session: Session | undefined };

/** What a browser tab shows first: how to install the app, or which browser is able to do it. */
export function InstallPage({ session }: Props) {
  const { isInstalled } = useInstallOffer();
  const isNew = session?.state === "none";
  switch (browser()) {
    case "chromium":
      return isInstalled ? <Installed isNew={isNew} /> : <InChromium isNew={isNew} />;
    case "safari":
      return <InSafari isNew={isNew} again={enterAgain(session)} />;
    default:
      return <OtherBrowser again={enterAgain(session)} />;
  }
}

/** An app installed by Safari, like another browser, does not see what this one has saved. */
function enterAgain(session: Session | undefined): string | undefined {
  if (session?.state === "none") return undefined;
  const isHead = session?.state === "active" && session.member === session.family.head;
  return isHead
    ? "Там нужно войти заново. Код для этого возьмите здесь, в браузере: кружки с буквами вверху, затем «Подключить своё устройство»."
    : "Там нужно войти заново, с тем же именем. Код даст глава семьи: кружки с буквами вверху, затем «Пригласить».";
}

function InChromium({ isNew }: { isNew: boolean }) {
  const { prompt } = useInstallOffer();
  return (
    <Page
      title="Установите Авоську"
      action={
        prompt && (
          <button type="button" className="primary wide" onClick={() => void install()}>
            Установить
          </button>
        )
      }
    >
      <About />
      {isAndroid ? (
        <>
          <h2>{prompt ? "Или через меню браузера" : "Как установить"}</h2>
          <ol className="install-steps">
            <Step picture="android-menu">
              Откройте меню <b>⋮</b> справа от адреса и выберите <b>«Добавить на гл. экран»</b>.
            </Step>
            <Step picture="android-install">
              Нажмите <b>«Установить»</b>.
            </Step>
            <Step>
              <OpenIt isNew={isNew} />
            </Step>
          </ol>
        </>
      ) : (
        <p>Кнопка установки есть и в самом браузере, справа в адресной строке.</p>
      )}
    </Page>
  );
}

/** Safari gives a page no way to start this, not even through its share sheet. */
function InSafari({ isNew, again }: { isNew: boolean; again: string | undefined }) {
  return (
    <Page title="Установите Авоську">
      <About />
      <h2>Как установить</h2>
      <ol className="install-steps">
        <Step picture="ios-menu">
          Нажмите кнопку меню рядом с адресом. Если там уже видна <b>«Поделиться»</b>, нажмите её.
        </Step>
        <Step picture="ios-share">
          Выберите <b>«Поделиться»</b>.
        </Step>
        <Step picture="ios-more">
          Нажмите <b>«Показать больше»</b>. Если такой кнопки нет, пролистайте список вниз.
        </Step>
        <Step picture="ios-home-screen">
          Выберите <b>«Добавить на экран „Домой“»</b>.
        </Step>
        <Step picture="ios-add">
          Нажмите <b>«Добавить»</b>.
        </Step>
        <Step>
          <OpenIt isNew={isNew} />
          {again && ` ${again}`}
        </Step>
      </ol>
    </Page>
  );
}

function OtherBrowser({ again }: { again: string | undefined }) {
  const name = isApplePhone ? "Safari" : "Chrome";
  const link = useAddress();
  const shown = useRef<HTMLParagraphElement>(null);
  const [copied, setCopied] = useState<string>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
    } catch {
      // The person can still copy the link that is on the screen.
      if (shown.current) getSelection()?.selectAllChildren(shown.current);
    }
  };
  return (
    <Page
      title={`Откройте Авоську в ${name}`}
      action={
        <button type="button" className="primary wide" onClick={() => void copy()}>
          {copied === link ? "Ссылка скопирована" : "Скопировать ссылку"}
        </button>
      }
    >
      <p>
        Пожалуйста, откройте Авоську в {name}: так удобнее всего. Там она станет обычным приложением
        со своим значком, а этот браузер так не умеет.
      </p>
      <p>Скопируйте ссылку и вставьте её в адресную строку {name}:</p>
      <p ref={shown} className="install-link">
        {link}
      </p>
      {again && <p>{again}</p>}
    </Page>
  );
}

function Installed({ isNew }: { isNew: boolean }) {
  return (
    <Page title="Готово">
      <p>Значок Авоськи появится через несколько секунд.</p>
      <p>
        <OpenIt isNew={isNew} />
      </p>
    </Page>
  );
}

const About = () => (
  <p>
    Она станет обычным приложением со своим значком: будет открываться сразу со списком и без
    адресной строки.
  </p>
);

/** The code works once, so it has to be typed in the app and not in the browser. */
function OpenIt({ isNew }: { isNew: boolean }) {
  const digits = useAddress().split("#")[1]?.replace(/\D/g, "") ?? "";
  if (!isNew) return "Откройте Авоську по новому значку.";
  if (digits.length !== 6) {
    return "Откройте Авоську по новому значку и введите код приглашения там. Он сработает только один раз.";
  }
  return (
    <>
      Откройте Авоську по новому значку и введите там код{" "}
      <b className="install-code">
        {digits.slice(0, 3)} {digits.slice(3)}
      </b>
      . Он сработает только один раз.
    </>
  );
}

/** A newer link may open in this very tab: then only the part after "#" changes. */
const useAddress = () => useSyncExternalStore(onHashChange, () => location.href);

function onHashChange(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function Step({ picture, children }: { picture?: keyof typeof PICTURES; children: ReactNode }) {
  return (
    <li>
      <p>{children}</p>
      {picture && (
        <img src={`/install/${picture}.webp`} alt="" width={720} height={PICTURES[picture]} />
      )}
    </li>
  );
}

function Page({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="install">
      <div className="install-scroll">
        <div className="install-body">
          <img className="install-bag" src={bagUrl} alt="" width={112} height={112} />
          <h1>{title}</h1>
          {children}
        </div>
      </div>
      <div className="install-actions">
        {action}
        <button type="button" className="secondary quiet wide" onClick={stayInBrowser}>
          Продолжить в браузере
        </button>
      </div>
    </main>
  );
}
