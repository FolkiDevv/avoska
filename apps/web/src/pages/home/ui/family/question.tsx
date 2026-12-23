import { type ReactNode, useState } from "react";
import { explain } from "../../lib/server-errors";
import { useScreens } from "../../model/home-context";
import { Sheet, useSheet } from "../sheet/sheet";

type Props = {
  title: string;
  children: ReactNode;
  yes: string;
  danger?: boolean;
  onYes: () => Promise<void>;
};

/** Asks once more before something that only the server can do and nobody can easily undo. */
export function Question({ title, children, yes, danger = false, onYes }: Props) {
  const screens = useScreens();
  const { close } = useSheet();
  const [busy, setBusy] = useState(false);
  const answer = async () => {
    setBusy(true);
    try {
      await onYes();
    } catch (error) {
      screens.notify(explain(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet label={title}>
      <p>{children}</p>
      <button
        type="button"
        className={danger ? "primary danger wide" : "primary wide"}
        disabled={busy}
        onClick={() => void answer()}
      >
        {yes}
      </button>
      <button type="button" className="secondary wide" onClick={close}>
        Отмена
      </button>
    </Sheet>
  );
}
