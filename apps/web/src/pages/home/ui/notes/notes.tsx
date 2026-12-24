import { useSyncExternalStore } from "react";
import { plural } from "../../lib/words";
import { useHome } from "../../model/home-context";
import { useScreensState } from "../../model/screens";
import "./notes.css";

/** What a person should know now: no network, no room on the phone, somebody at the door. */
export function Notes() {
  const { client, screens, session } = useHome();
  const { online, unsent, stored } = useSyncExternalStore(client.subscribe, () => client.state);
  const { sheets } = useScreensState(screens);
  const [request] = session.requests.filter(({ name }) => name !== null);
  const isAnswering = sheets.some(({ view }) => view.type === "invite");
  return (
    <>
      {!stored && (
        <p className="note" role="alert">
          Телефон не сохраняет изменения: на нём нет места. Не закрывайте приложение, пока нет
          интернета.
        </p>
      )}
      {!online && (
        <p className="note" role="status">
          {navigator.onLine ? "Нет связи с сервером." : "Нет интернета."} {unsentText(unsent)}
        </p>
      )}
      {online && request && !isAnswering && (
        <button type="button" className="knock" onClick={() => screens.open({ type: "invite" })}>
          <span>{request.name || "Новый участник"} хочет войти</span>
          <b>Ответить</b>
        </button>
      )}
    </>
  );
}

function unsentText(count: number): string {
  if (count === 0) return "Можно продолжать, всё сохранится.";
  const what = plural(
    count,
    "изменение отправится",
    "изменения отправятся",
    "изменений отправятся",
  );
  return `${count} ${what}, когда появится связь.`;
}
