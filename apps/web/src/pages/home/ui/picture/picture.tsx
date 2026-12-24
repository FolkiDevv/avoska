import type { FamilyList } from "@avoska/domain";
import { type CSSProperties, type ReactNode, useState, useSyncExternalStore } from "react";
import { photoUrl } from "@/entities/family";
import { Emoji } from "@/shared/ui/emoji";
import { useHome } from "../../model/home-context";
import "./picture.css";

/** Plain values, so a row can compare them and skip a redraw. */
export type PictureProps = {
  photo: string | undefined;
  /** Stands in for a photo that has not come yet. */
  icon: string | undefined;
  letter: string;
  tint: string;
};

export function pictureOf(list: FamilyList, product: string): PictureProps {
  const { photo, icon } = list.look(product);
  return {
    photo,
    icon: photo ? list.recognized(product).icon : icon,
    letter: list.name(product).name.charAt(0),
    tint: list.departmentOf(product).tint,
  };
}

type Size = "small" | "large" | undefined;

export function Picture({ tint, size, ...look }: PictureProps & { size?: Size }) {
  return (
    <Tile tint={tint} size={size}>
      <PictureContent {...look} />
    </Tile>
  );
}

/** Without its coloured tile, for a card that has a colour itself. */
export function PictureContent({
  photo,
  icon,
  letter,
  lazy = false,
}: Omit<PictureProps, "tint"> & { lazy?: boolean }) {
  const { photos } = useHome().client;
  const revision = useSyncExternalStore(photos.subscribe, () => photos.revision);
  const [missing, setMissing] = useState("");
  const attempt = `${photo} ${revision}`;
  if (photo && missing !== attempt) {
    return (
      <img
        key={photo}
        className="photo"
        src={photoUrl(photo, "small", revision)}
        alt=""
        draggable={false}
        loading={lazy ? "lazy" : "eager"}
        onError={() => setMissing(attempt)}
      />
    );
  }
  return icon ? <Emoji name={icon} lazy={lazy} /> : <b className="letter">{letter}</b>;
}

export function Tile({ tint, size, children }: { tint: string; size?: Size; children: ReactNode }) {
  return (
    <span className="picture" data-size={size} style={tintStyle(tint)}>
      {children}
    </span>
  );
}

export function tintStyle(tint: string): CSSProperties {
  return { "--tint": tint } as CSSProperties;
}
