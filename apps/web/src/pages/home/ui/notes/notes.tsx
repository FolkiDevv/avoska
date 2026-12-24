import { useSyncExternalStore } from "react";
import { plural } from "../../lib/words";
import { useHome } from "../../model/home-context";
import "./notes.css";

/** What a person should know now: no network or no room on the phone. */
export function Notes() {
  const { client } = useHome();
  const { online, unsent, stored } = useSyncExternalStore(client.subscribe, () => client.state);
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
