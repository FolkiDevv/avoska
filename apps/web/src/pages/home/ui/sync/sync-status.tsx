import { LineIcon } from "@/shared/ui/line-icon";
import { shortMoment } from "../../lib/words";
import { useScreens, useToday } from "../../model/home-context";
import { type SyncStatus as Status, useCalmStatus, useSync } from "../../model/sync";
import "./sync-status.css";

export const STATUSES: Record<Exclude<Status, "lost">, string> = {
  loading: "Обновляю список…",
  sending: "Отправляю изменения…",
  photos: "Отправляю фото…",
  done: "Всё обновлено",
};

/** The line under the title: whether the list is fresh and the family has got the changes. */
export function SyncStatus() {
  const screens = useScreens();
  const today = useToday();
  const { status, syncedAt, unsent, photos } = useSync();
  const shown = useCalmStatus(status);
  const waiting = unsent + photos;
  let text = "Нет связи";
  if (shown !== "lost") text = STATUSES[shown];
  else if (waiting > 0) text += ` · в очереди ${waiting}`;
  else if (syncedAt) text += ` · список на ${shortMoment(syncedAt, today)}`;
  return (
    <div role="status">
      <button
        type="button"
        className="sync"
        data-status={shown}
        onClick={() => screens.open({ type: "sync" })}
      >
        <LineIcon name={shown === "done" ? "check" : shown === "lost" ? "offline" : "sync"} />
        <span>{text}</span>
      </button>
    </div>
  );
}
