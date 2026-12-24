import { MAX_PERSON } from "@avoska/domain";
import { type ReactNode, useEffect, useState } from "react";
import type { FamilyClient, FamilyState, Notice } from "@/entities/family";
import { Refused, Unreachable } from "@/shared/api";
import { bagUrl } from "@/shared/ui/emoji";
import "./join-page.css";

const NOTICES: Record<Notice, string> = {
  revoked: "Это устройство отключили от семьи. Чтобы вернуться, попросите новый код.",
  "not-admitted": "Вас не впустили, или приглашение отменили. Попросите новый код.",
  "unknown-device":
    "Сервер не узнал это устройство. Список на нём сохранён, войдите по новому коду.",
};

const REASONS: Record<string, string> = {
  "wrong-code": "Код не подошёл. Он действует 10 минут и только один раз, попросите новый.",
  "too-many-tries": "Слишком много попыток. Попробуйте через 10 минут.",
  "not-found": "Приглашение больше не действует. Попросите новый код.",
  "no-access": "Приглашение больше не действует. Попросите новый код.",
};

type Props = { client: FamilyClient; state: FamilyState };

/** The way into a family: a code, a name and the answer of the head. */
export function JoinPage({ client, state: { session, notice } }: Props) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (problem) {
      setError(explain(problem));
      // The invitation may be gone, then the entrance starts over.
      if (problem instanceof Refused) await client.refresh();
    } finally {
      setBusy(false);
    }
  };

  switch (session?.state) {
    case "active":
      return <Waiting title="Загружаем список" text="Это займёт несколько секунд." />;
    case "waiting":
      return (
        <Waiting title="Ждём разрешения" text="Попросите главу семьи нажать «Впустить».">
          <button
            type="button"
            className="secondary wide"
            disabled={busy}
            onClick={() => void run(() => client.cancelJoin())}
          >
            Отменить
          </button>
          <Problem text={error} />
        </Waiting>
      );
    case "entered":
      return <NameStep client={client} busy={busy} error={error} run={run} />;
    default:
      return (
        <CodeStep
          busy={busy}
          error={error ?? (notice && NOTICES[notice])}
          onCode={(code) => void run(() => client.join(code))}
          onError={setError}
        />
      );
  }
}

function explain(problem: unknown): string {
  if (problem instanceof Unreachable) {
    return "Для первого входа нужен интернет. Включите его и попробуйте снова.";
  }
  if (problem instanceof Refused) return REASONS[problem.reason] ?? "Не получилось. Попробуйте ещё";
  throw problem;
}

function CodeStep({
  busy,
  error,
  onCode,
  onError,
}: {
  busy: boolean;
  error: string | undefined;
  onCode: (code: string) => void;
  onError: (text: string) => void;
}) {
  // The QR code of the head opens the app with the code after "#", which never reaches a log.
  const [code, setCode] = useState(() => pretty(location.hash));
  // A newer link may open in this very tab: then only the part after "#" changes.
  useEffect(() => {
    const take = () => {
      if (location.hash.length > 1) setCode(pretty(location.hash));
    };
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
  const submit = () => {
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      onError("В коде 6 цифр.");
      return;
    }
    history.replaceState(null, "", "/");
    onCode(digits);
  };
  return (
    <main className="join">
      <div className="join-hero">
        <img src={bagUrl} alt="" width={216} height={216} decoding="sync" />
      </div>
      <div className="join-body">
        <h1 className="join-brand">Авоська</h1>
        <p>Один список покупок на всю семью. Работает и без интернета.</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label className="field-label" htmlFor="code">
            Код приглашения
          </label>
          <div className="field-line">
            <input
              id="code"
              className="field join-code"
              value={code}
              onChange={(event) => setCode(pretty(event.target.value))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000 000"
              aria-describedby="code-error"
            />
            <button type="submit" className="primary" disabled={busy}>
              Войти
            </button>
          </div>
          <Problem id="code-error" text={error} />
        </form>
        <p className="join-hint">
          Код покажет глава семьи: кружки с буквами вверху, затем «Пригласить».
        </p>
        {isSafariTab() && (
          <p className="join-hint">
            <b>На iPhone сначала установите приложение:</b> «Поделиться», затем «На экран „Домой“».
            Откройте Авоську оттуда и введите код там: он сработает только один раз.
          </p>
        )}
      </div>
    </main>
  );
}

function pretty(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 6);
  return digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
}

/** On an iPhone an installed app does not see what the browser has saved, the access included. */
function isSafariTab(): boolean {
  const { standalone } = navigator as { standalone?: boolean };
  return standalone === false && /iPhone|iPad/.test(navigator.userAgent);
}

function NameStep({
  client,
  busy,
  error,
  run,
}: {
  client: FamilyClient;
  busy: boolean;
  error: string | undefined;
  run: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [isTaken, setTaken] = useState(false);
  const introduce = (same?: boolean) =>
    void run(async () => setTaken(!(await client.introduce(name.trim(), same))));

  if (isTaken) {
    return (
      <main className="join">
        <div className="join-body" data-plain>
          <h1>Это вы?</h1>
          <p>Участник с именем {name.trim()} уже есть в семье.</p>
          <button
            type="button"
            className="primary wide"
            disabled={busy}
            onClick={() => introduce(true)}
          >
            Да, это я
          </button>
          <button
            type="button"
            className="secondary wide"
            disabled={busy}
            onClick={() => introduce(false)}
          >
            Нет, другой человек
          </button>
          <Problem text={error} />
        </div>
      </main>
    );
  }
  return (
    <main className="join">
      <div className="join-body" data-plain>
        <h1>Как вас зовут?</h1>
        <p>
          Имя увидит только ваша семья. Если вы уже в ней с другого устройства, напишите то же имя.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) introduce();
          }}
        >
          <label className="field-label" htmlFor="name">
            Имя
          </label>
          <div className="field-line">
            <input
              id="name"
              className="field"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={MAX_PERSON}
              autoComplete="given-name"
            />
            <button type="submit" className="primary" disabled={busy}>
              Готово
            </button>
          </div>
          <Problem text={error} />
        </form>
        <button
          type="button"
          className="secondary quiet wide join-skip"
          disabled={busy}
          onClick={() => {
            setName("");
            void run(() => client.introduce(""));
          }}
        >
          Пропустить
        </button>
      </div>
    </main>
  );
}

function Waiting({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <main className="join">
      <div className="join-body" data-waiting>
        <span className="join-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </main>
  );
}

function Problem({ id, text }: { id?: string; text: string | undefined }) {
  return (
    <p id={id} className="join-error" role="alert">
      {text}
    </p>
  );
}
