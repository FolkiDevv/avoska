import type { FamilyList } from "@avoska/domain";
import { photoUrl } from "@/entities/family";
import { emojiUrl } from "@/shared/ui/emoji";

/** Loads the pictures of the first screen ahead, so it appears whole and not piece by piece. */
export async function readyFirstPictures(list: FamilyList) {
  const shown = [...list.cart(), ...list.suggestions(Date.now())];
  const urls = shown.map(({ product }) => {
    const { photo, icon } = list.look(product);
    return photo ? photoUrl(photo, "small") : icon && emojiUrl(icon);
  });
  await Promise.all(Array.from(new Set(urls), ready));
}

async function ready(url: string | undefined) {
  if (!url) return;
  const image = new Image();
  image.src = url;
  // A photo that is not here yet gets its place taken by an icon.
  await image.decode().catch(() => {});
}
