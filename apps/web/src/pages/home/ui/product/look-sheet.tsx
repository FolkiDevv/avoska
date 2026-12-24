import { iconsOf, setLook } from "@avoska/domain";
import { useState } from "react";
import { LineIcon } from "@/shared/ui/line-icon";
import { useHome, useList } from "../../model/home-context";
import { IconGrid } from "../icon-grid/icon-grid";
import { Sheet, useSheet } from "../sheet/sheet";
import "./look-sheet.css";

export function LookSheet({ product }: { product: string }) {
  const list = useList();
  const { client, screens } = useHome();
  const { close } = useSheet();
  const [isBusy, setBusy] = useState(false);

  const takePhoto = async (file: File) => {
    setBusy(true);
    try {
      const photo = await client.photos.add(file);
      setLook(list, product, { photo });
      client.photos.exchange(list);
      close();
    } catch (error) {
      console.error(error);
      setBusy(false);
      screens.notify("Не удалось открыть фото. Попробуйте другой файл");
    }
  };

  return (
    <Sheet label="Картинка">
      <div className="shots" aria-busy={isBusy}>
        <PhotoButton label="Снять" fromCamera disabled={isBusy} onPhoto={takePhoto} />
        <PhotoButton label="Из галереи" disabled={isBusy} onPhoto={takePhoto} />
      </div>
      <p className="dim" role="status">
        {isBusy
          ? "Готовим фото…"
          : "Снимите упаковку: фото увидит вся семья, и в магазине легче взять то самое."}
      </p>
      {list.hasOwnLook(product) && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setLook(list, product, undefined);
            close();
          }}
        >
          Вернуть обычную
        </button>
      )}
      <h3>Или выберите значок</h3>
      <IconGrid
        first={iconsOf(list.departmentOf(product).id)}
        chosen={list.look(product).icon}
        onChoose={(icon) => {
          setLook(list, product, { icon });
          close();
        }}
      />
    </Sheet>
  );
}

function PhotoButton({
  label,
  fromCamera = false,
  disabled,
  onPhoto,
}: {
  label: string;
  fromCamera?: boolean;
  disabled: boolean;
  onPhoto: (file: File) => void;
}) {
  return (
    <label className="shot" data-main={fromCamera || undefined}>
      {fromCamera && <LineIcon name="camera" />}
      <span>{label}</span>
      <input
        type="file"
        accept="image/*"
        capture={fromCamera ? "environment" : undefined}
        disabled={disabled}
        onChange={({ currentTarget }) => {
          const file = currentTarget.files?.[0];
          // The same file may be chosen again after a mistake.
          currentTarget.value = "";
          if (file) onPhoto(file);
        }}
      />
    </label>
  );
}
