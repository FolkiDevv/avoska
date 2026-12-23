import { useScreens } from "../../model/home-context";
import { useScreensState } from "../../model/screens";
import "./toast.css";

/** The answer to the last action. An open sheet covers the page, so then the sheet shows it. */
export function Toast({ onSheet = false }: { onSheet?: boolean }) {
  const screens = useScreens();
  const { toast } = useScreensState(screens);
  return (
    <div className="toast-place" role="status" data-on-sheet={onSheet || undefined}>
      {toast && (
        <div key={toast.id} className="toast">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                screens.dismiss();
              }}
            >
              Вернуть
            </button>
          )}
        </div>
      )}
    </div>
  );
}
