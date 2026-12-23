import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { LineIcon } from "@/shared/ui/line-icon";
import { dragToClose } from "../../lib/drag-to-close";
import { useScreens } from "../../model/home-context";
import type { OpenSheet } from "../../model/screens";
import { Toast } from "../toast/toast";
import "./sheet.css";

type Place = OpenSheet & { isFirst: boolean; isTop: boolean };

/** The place of a sheet among the others. `SheetStack` fills it in. */
export const SheetContext = createContext<Place | null>(null);

const OPEN = { duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" };
const CLOSE = { duration: 200, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" } as const;

type Props = {
  label: string;
  /** Stands between the buttons. Without it the label is the title. */
  header?: ReactNode;
  /** Stays in place while the rest scrolls. */
  pinned?: ReactNode;
  /** A word instead of the cross, when closing means that the work is done. */
  done?: string;
  /** Takes the whole height at once, so it does not jump while the content changes. */
  tall?: boolean;
  /** Gets the focus instead of the sheet itself, and brings the keyboard. */
  focusOn?: RefObject<HTMLInputElement | null>;
  children: ReactNode;
};

export function useSheet() {
  const place = use(SheetContext);
  const screens = useScreens();
  if (!place) throw new Error("A sheet has to be opened through Screens");
  return { ...place, close: () => screens.close(place.id) };
}

export function Sheet({ label, header, pinned, done, tall = false, focusOn, children }: Props) {
  const { id, isFirst, isTop, closing, close } = useSheet();
  const screens = useScreens();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const pulled = useRef(0);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // The dialog would choose the first field and bring the keyboard. Here it comes only on demand.
    (focusOn?.current ?? panel.current)?.focus({ preventScroll: true });
    panel.current?.animate({ transform: ["translateY(100%)", "none"] }, OPEN);
    veil.current?.animate({ opacity: [0, 1] }, OPEN);
    return () => element?.close();
  }, [focusOn]);

  useEffect(() => {
    if (!closing || !panel.current) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const from = `translateY(${pulled.current}px)`;
    const animation = panel.current.animate({ transform: [from, "translateY(100%)"] }, CLOSE);
    veil.current?.animate({ opacity: 0 }, CLOSE);
    animation.onfinish = () => screens.remove(id);
    return () => animation.cancel();
  }, [closing, id, screens]);

  useEffect(() => {
    const sheet = panel.current;
    if (!sheet || !body.current) return;
    const show = (offset: number) => {
      pulled.current = offset;
      sheet.style.transform = offset ? `translateY(${offset}px)` : "";
      const visible = 1 - offset / sheet.offsetHeight;
      if (veil.current) veil.current.style.opacity = offset ? String(visible) : "";
    };
    return dragToClose(sheet, {
      scroller: body.current,
      onMove: show,
      onEnd: (offset, _, closes) => {
        if (closes) {
          screens.close(id);
          return;
        }
        sheet.animate({ transform: [`translateY(${offset}px)`, "none"] }, OPEN);
        show(0);
      },
    });
  }, [id, screens]);

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={label}
      onCancel={(event) => {
        // Escape and the back gesture of Android come here. A file picker sends its own "cancel".
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      onClose={() => {
        if (!dialog.current?.open) screens.remove(id);
      }}
    >
      <button
        ref={veil}
        type="button"
        className="sheet-veil"
        data-nested={!isFirst || undefined}
        tabIndex={-1}
        aria-label="Закрыть"
        onClick={close}
      />
      <div ref={panel} className="sheet-panel" data-tall={tall || undefined} tabIndex={-1}>
        <header className="sheet-header">
          {!isFirst && (
            <button type="button" className="round" aria-label="Назад" onClick={close}>
              <LineIcon name="back" />
            </button>
          )}
          <div className="sheet-title">{header ?? <h2>{label}</h2>}</div>
          {done ? (
            <button type="button" className="link" onClick={() => screens.closeAll()}>
              {done}
            </button>
          ) : (
            <button
              type="button"
              className="round"
              aria-label="Закрыть"
              onClick={() => screens.closeAll()}
            >
              <LineIcon name="close" />
            </button>
          )}
        </header>
        {pinned && <div className="sheet-pinned">{pinned}</div>}
        <div ref={body} className="sheet-body">
          {children}
        </div>
      </div>
      {isTop && <Toast onSheet />}
    </dialog>
  );
}
