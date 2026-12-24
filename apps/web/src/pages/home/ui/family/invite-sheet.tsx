import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { LineIcon } from "@/shared/ui/line-icon";
import { explain } from "../../lib/server-errors";
import { personName } from "../../lib/words";
import { useHome, useList } from "../../model/home-context";
import { Sheet } from "../sheet/sheet";
import "./invite-sheet.css";

const COPIED_TIME = 2000;

const QrCode = lazy(async () => ({ default: (await import("./qr-code")).QrCode }));

/** Shows a code for another person or, with `own`, for one more device of the head. */
export function InviteSheet({ own = false }: { own?: boolean }) {
  const list = useList();
  const { client, screens, session } = useHome();
  const online = useSyncExternalStore(client.subscribe, () => client.state.online);
  const [isReady, setReady] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [openedAt] = useState(Date.now);
  /** Devices of the family before the code. The one that is not here has come with it. */
  const [known, setKnown] = useState(session.devices);
  const { invite } = session;
  // A code that ran out before is of no use, one that runs out here says so.
  const code = invite?.own === own && invite.expiresAt > openedAt ? invite : null;
  // The head may have typed the own name after a code for others. The code for own devices helps then.
  const isJoining = !own && session.requests.length > 0;
  const joined = session.devices.find(({ id }) => !known.some((device) => device.id === id));

  const renew = async () => {
    setKnown(session.devices);
    setBusy(true);
    try {
      await client.invite(own);
    } catch (error) {
      screens.notify(explain(error));
    } finally {
      setBusy(false);
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: an open sheet asks for a code only once, not after every change
  useEffect(() => {
    if (!online || isReady) return;
    setReady(true);
    if (!code && !isJoining) void renew();
  }, [online, isReady]);

  const label = own ? "Своё устройство" : "Пригласить";
  if (!online) {
    return (
      <Sheet label={label}>
        <p>Чтобы получить код, нужен интернет. Включите его и попробуйте снова.</p>
      </Sheet>
    );
  }
  const newCode = <NewCode isBusy={isBusy} onClick={() => void renew()} />;
  if (code) {
    return (
      <Sheet label={label}>
        <Code key={code.code} {...code} isBusy={isBusy} onRenew={() => void renew()} />
      </Sheet>
    );
  }
  if (isJoining) {
    return (
      <Sheet label={label}>
        <p>
          Код ввели на новом устройстве. Ждём, пока там напишут имя. Новый код отменит этот вход.
        </p>
        {newCode}
      </Sheet>
    );
  }
  if (joined) {
    return (
      <Sheet label={label}>
        <p>
          {joined.member === session.member
            ? "Готово, устройство подключено."
            : `Готово, ${personName(list, joined.member)} теперь в семье.`}
        </p>
      </Sheet>
    );
  }
  return (
    <Sheet label={label}>
      {isReady && !isBusy && (
        <>
          <p>Код больше не действует.</p>
          {newCode}
        </>
      )}
    </Sheet>
  );
}

function NewCode({
  isBusy,
  quiet = false,
  onClick,
}: {
  isBusy: boolean;
  quiet?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={quiet ? "secondary quiet wide" : "secondary wide"}
      disabled={isBusy}
      onClick={onClick}
    >
      Новый код
    </button>
  );
}

function Code({
  code,
  own,
  expiresAt,
  isBusy,
  onRenew,
}: {
  code: string;
  own: boolean;
  expiresAt: number;
  isBusy: boolean;
  onRenew: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.ceil((expiresAt - now) / 1000);
  if (seconds <= 0) {
    return (
      <>
        <p>Код больше не действует.</p>
        <NewCode isBusy={isBusy} onClick={onRenew} />
      </>
    );
  }
  const left = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const link = `${location.origin}/#${code}`;
  return (
    <div className="invite">
      <div className="invite-qr">
        <Suspense>
          <QrCode text={link} />
        </Suspense>
      </div>
      <p>
        Наведите камеру {own ? "своего второго устройства" : "другого телефона"}. Или откройте там{" "}
        <b>{location.host}</b> и введите код:
      </p>
      <output aria-label={`Код ${[...code].join(" ")}`}>
        {code.slice(0, 3)} {code.slice(3)}
      </output>
      <p className="dim">
        {own
          ? "Никому не давайте этот код и ссылку: с ними входят под вашим именем и управляют семьёй."
          : "Кто введёт код или откроет ссылку, сразу войдёт в семью."}{" "}
        Сработает один раз. Осталось {left}
      </p>
      <CopyLink link={link} />
      <NewCode quiet isBusy={isBusy} onClick={onRenew} />
    </div>
  );
}

function CopyLink({ link }: { link: string }) {
  const { screens } = useHome();
  const [isCopied, setCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_TIME);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      screens.notify("Ссылка скопирована");
    } catch {
      // The browser may forbid it. The code on the same sheet still works.
      screens.notify("Ссылка не скопировалась. Воспользуйтесь кодом");
    }
  };
  return (
    <button type="button" className="primary wide" onClick={() => void copy()}>
      <LineIcon name={isCopied ? "check" : "copy"} />
      {isCopied ? "Скопировано" : "Скопировать ссылку"}
    </button>
  );
}
