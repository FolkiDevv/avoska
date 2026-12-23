import { normalizeName } from "@avoska/domain";
import { lazy, type ReactNode, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { explain } from "../../lib/server-errors";
import { personName } from "../../lib/words";
import { useHome, useList } from "../../model/home-context";
import { Avatar } from "../avatar/avatar";
import { Sheet, useSheet } from "../sheet/sheet";
import "./invite-sheet.css";

const QrCode = lazy(async () => ({ default: (await import("./qr-code")).QrCode }));

type Request = { id: string; name: string | null };

export function InviteSheet() {
  const { client, screens, session } = useHome();
  const { close } = useSheet();
  const online = useSyncExternalStore(client.subscribe, () => client.state.online);
  const [asked, setAsked] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [openedAt] = useState(Date.now);
  // A code that ran out before is of no use, one that runs out here says so.
  const invite = session.invite && session.invite.expiresAt > openedAt ? session.invite : null;
  // A person who has typed the name can be answered. The one who is still typing can wait.
  const request = session.requests.find(({ name }) => name !== null) ?? session.requests[0];

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      screens.notify(explain(error));
    } finally {
      setBusy(false);
    }
  };
  const isNeeded = online && !invite && !request && !asked;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `run` differs in every render, one code is enough
  useEffect(() => {
    if (!isNeeded) return;
    setAsked(true);
    void run(client.invite);
  }, [isNeeded, client]);

  if (!online) {
    return (
      <Sheet label="Пригласить">
        <p>Чтобы пригласить, нужен интернет. Включите его и попробуйте снова.</p>
      </Sheet>
    );
  }
  if (request?.name != null) {
    return (
      <Sheet label="Впустить?">
        <Admission
          request={{ ...request, name: request.name }}
          isBusy={isBusy}
          onAdmit={(member, name) =>
            void run(async () => {
              await client.admit(request.id, member);
              close();
              screens.notify(name ? `${name}: теперь в семье` : "Новый участник теперь в семье");
            })
          }
          onRefuse={() =>
            void run(async () => {
              await client.refuse(request.id);
              close();
            })
          }
        />
      </Sheet>
    );
  }
  const newCode = (
    <button
      type="button"
      className="secondary wide"
      disabled={isBusy}
      onClick={() => void run(client.invite)}
    >
      Новый код
    </button>
  );
  if (request) {
    return (
      <Sheet label="Пригласить">
        <p>Код ввели на новом устройстве. Ждём, пока там напишут имя.</p>
        {newCode}
      </Sheet>
    );
  }
  return (
    <Sheet label="Пригласить">
      {invite && <Code key={invite.code} {...invite} expired={newCode} />}
    </Sheet>
  );
}

function Code({
  code,
  expiresAt,
  expired,
}: {
  code: string;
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
        Наведите камеру другого телефона. Или откройте там <b>{location.host}</b> и введите код:
      </p>
      <output aria-label={`Код ${[...code].join(" ")}`}>
        {code.slice(0, 3)} {code.slice(3)}
      </output>
      <p className="dim">Сработает один раз. Осталось {left}</p>
      {expired}
    </div>
  );
}

function Admission({
  request: { name },
  isBusy,
  onAdmit,
  onRefuse,
}: {
  request: Request & { name: string };
  isBusy: boolean;
  onAdmit: (member: string | null, name: string) => void;
  onRefuse: () => void;
}) {
  const list = useList();
  const { session } = useHome();
  const key = normalizeName(name);
  const twin = key
    ? [...list.people()].find(([, other]) => normalizeName(other) === key)?.[0]
    : undefined;
  return (
    <div className="admission">
      <Avatar name={name || "?"} color="var(--leaf)" size="large" />
      <b>{name ? `${name} хочет войти в семью` : "Новый участник хочет войти в семью"}</b>
      {twin ? (
        <p className="dim">
          Участник с именем {name} уже есть. Это второе устройство или другой человек?
          {twin === session.family.head && " Второе устройство главы тоже сможет управлять семьёй."}
        </p>
      ) : (
        <p className="dim">Впускайте, только если этот код дали вы.</p>
      )}
      {twin ? (
        <>
          <button
            type="button"
            className="primary wide"
            disabled={isBusy}
            onClick={() => onAdmit(twin, personName(list, twin))}
          >
            Второе устройство, впустить
          </button>
          <button
            type="button"
            className="secondary wide"
            disabled={isBusy}
            onClick={() => onAdmit(null, name)}
          >
            Другой человек, впустить
          </button>
        </>
      ) : (
        <button
          type="button"
          className="primary wide"
          disabled={isBusy}
          onClick={() => onAdmit(null, name)}
        >
          Впустить
        </button>
      )}
      <button type="button" className="secondary danger wide" disabled={isBusy} onClick={onRefuse}>
        Не впускать
      </button>
    </div>
  );
}
