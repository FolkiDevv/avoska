import { lazy, type ReactNode, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { explain } from "../../lib/server-errors";
import { personName } from "../../lib/words";
import { useHome, useList } from "../../model/home-context";
import { Sheet } from "../sheet/sheet";
import "./invite-sheet.css";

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
  const newCode = (
    <button type="button" className="secondary wide" disabled={isBusy} onClick={() => void renew()}>
      Новый код
    </button>
  );
  if (code) {
    return (
      <Sheet label={label}>
        <Code key={code.code} {...code} expired={newCode} />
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

function Code({
  code,
  own,
  expiresAt,
  expired,
}: {
  code: string;
  own: boolean;
  expiresAt: number;
  expired: ReactNode;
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
        {expired}
      </>
    );
  }
  const left = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="invite">
      <div className="invite-qr">
        <Suspense>
          <QrCode text={`${location.origin}/#${code}`} />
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
          ? "Никому не давайте этот код: с ним входят под вашим именем и управляют семьёй."
          : "Кто введёт код, сразу войдёт в семью."}{" "}
        Сработает один раз. Осталось {left}
      </p>
      {expired}
    </div>
  );
}
