import { setLook } from "@avoska/domain";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { photoUrl } from "@/entities/family";
import { LineIcon } from "@/shared/ui/line-icon";
import { pinchZoom } from "../../lib/pinch-zoom";
import { titleOf } from "../../lib/words";
import { useHome, useList } from "../../model/home-context";
import { useSheet } from "../sheet/sheet";
import "./photo-viewer.css";

const FADE = { duration: 180, easing: "ease-out", fill: "forwards" } as const;

/** The photo of a product on the whole screen, to find the same pack in the shop. */
export function PhotoViewer({ product }: { product: string }) {
  const list = useList();
  const { screens } = useHome();
  const { id, closing, close } = useSheet();
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLButtonElement>(null);
  const picture = useRef<HTMLSpanElement>(null);
  const { name, kind } = list.name(product);
  const { photo } = list.look(product);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.animate({ opacity: [0, 1] }, FADE);
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!closing) return;
    const animation = dialog.current?.animate({ opacity: 0 }, FADE);
    if (animation) animation.onfinish = () => screens.remove(id);
    return () => animation?.cancel();
  }, [closing, id, screens]);

  // Another phone may remove the photo.
  useEffect(() => {
    if (!photo) screens.close(id);
  }, [photo, id, screens]);

  useEffect(() => {
    if (!frame.current || !picture.current) return;
    return pinchZoom(frame.current, picture.current, {
      onPull: (offset) => {
        const shade = Math.max(0.3, 1 - offset / 500);
        dialog.current?.style.setProperty("--shade", String(shade));
      },
      onClose: () => screens.close(id),
    });
  }, [id, screens]);

  return (
    <dialog
      ref={dialog}
      className="photo-viewer"
      aria-label={`Фото: ${titleOf(list, product)}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={() => {
        if (!dialog.current?.open) screens.remove(id);
      }}
    >
      <header>
        <div>
          <h2>{name}</h2>
          {kind && <p>{kind}</p>}
        </div>
        <button type="button" aria-label="Закрыть фото" onClick={close}>
          <LineIcon name="close" />
        </button>
      </header>
      <button
        ref={frame}
        type="button"
        className="photo-frame"
        aria-label="Увеличить или уменьшить"
      >
        <span ref={picture}>{photo && <Photo key={photo} id={photo} />}</span>
      </button>
      <footer>
        <button type="button" onClick={() => screens.open({ type: "look", product })}>
          Заменить
        </button>
        <button
          type="button"
          onClick={() => {
            const undo = setLook(list, product, undefined);
            close();
            screens.notify("Фото убрано", undo);
          }}
        >
          Убрать фото
        </button>
      </footer>
    </dialog>
  );
}

/** The small copy is always on the phone. It fills the screen until the big one comes. */
function Photo({ id }: { id: string }) {
  const { client } = useHome();
  const { online } = useSyncExternalStore(client.subscribe, () => client.state);
  const revision = useSyncExternalStore(client.photos.subscribe, () => client.photos.revision);
  const [isSharp, setSharp] = useState(false);
  const attempt = `${revision} ${online}`;
  const [failed, setFailed] = useState("");
  return (
    <>
      {!isSharp && <img className="photo-blurred" src={photoUrl(id, "small")} alt="" />}
      {failed !== attempt && (
        <img
          src={photoUrl(id, "full", revision)}
          alt=""
          draggable={false}
          hidden={!isSharp}
          onLoad={() => setSharp(true)}
          onError={() => setFailed(attempt)}
        />
      )}
      {!isSharp && (
        <span className="photo-status" role="status">
          {online
            ? "Загружаем чёткое фото"
            : "Нет интернета. Чёткое фото загрузится, когда появится связь."}
        </span>
      )}
    </>
  );
}
