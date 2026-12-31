import { useSyncExternalStore } from "react";
import { momentOf, plural } from "../../lib/words";
import { useHome, useToday } from "../../model/home-context";
import { type SyncStatus, useSync } from "../../model/sync";
import { Sheet } from "../sheet/sheet";
import "./sync-sheet.css";
import { STATUSES } from "./sync-status";

const KEEP_GOING =
  "Приложением можно пользоваться дальше. Если связь пропадёт, отправка продолжится позже.";
const ABOUT: Record<Exclude<SyncStatus, "lost">, string> = {
  loading: "Списком уже можно пользоваться. Новое от семьи появится само.",
  sending: KEEP_GOING,
  photos: KEEP_GOING,
  done: "У вас свежий список, а ваши изменения уже отправлены семье.",
};

/** The status in full: what it means and what waits for the network. */
export function SyncSheet() {
  const { client } = useHome();
  const today = useToday();
  const { status, isFresh, syncedAt, unsent, photos } = useSync();
  const stored = useSyncExternalStore(client.subscribe, () => client.state.stored);
  const waiting = [
    unsent > 0 && `${unsent} ${plural(unsent, "изменение", "изменения", "изменений")}`,
    photos > 0 && `${photos}\u00a0фото`,
  ].filter(Boolean);
  const lost = navigator.onLine ? "Сервер не отвечает" : "Нет интернета";
  return (
    <Sheet label={status === "lost" ? lost : STATUSES[status]}>
      <p>{status === "lost" ? lostText(stored) : ABOUT[status]}</p>
      <dl className="facts">
        {syncedAt && (
          <div>
            <dt>Список обновлён</dt>
            <dd>{isFresh ? "только что" : momentOf(syncedAt, today)}</dd>
          </div>
        )}
        <div>
          <dt>Ждёт отправки</dt>
          <dd>{waiting.join(", ") || "ничего"}</dd>
        </div>
      </dl>
    </Sheet>
  );
}

function lostText(stored: boolean): string {
  return stored
    ? "Можно продолжать: всё сохраняется на телефоне и отправится само, когда появится связь."
    : "Изменения отправятся сами, когда появится связь. До этого не закрывайте приложение.";
}
