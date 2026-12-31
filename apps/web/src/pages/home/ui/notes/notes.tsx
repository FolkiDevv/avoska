import { useSyncExternalStore } from "react";
import { useHome } from "../../model/home-context";
import "./notes.css";

/** What a person should know now: no room on the phone. */
export function Notes() {
  const { client } = useHome();
  const stored = useSyncExternalStore(client.subscribe, () => client.state.stored);
  if (stored) return null;
  return (
    <p className="note" role="alert">
      Телефон не сохраняет изменения: на нём нет места. Не закрывайте приложение, пока нет
      интернета.
    </p>
  );
}
