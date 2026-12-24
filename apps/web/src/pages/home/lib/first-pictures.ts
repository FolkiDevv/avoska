import type { FamilyList } from "@avoska/domain";
import { photoUrl } from "@/entities/family";
import { emojiUrl } from "@/shared/ui/emoji";

/** More rows than the tallest phone shows at once. Pictures below them load as they come. */
const FIRST_SCREEN = 12;

/**
 * Loads the pictures of the first screen ahead, so it appears whole and not piece by piece. Only of
 * the first screen: each picture costs a slow phone some work before the app can show anything.
 */
export async function readyFirstPictures(list: FamilyList, revision: number) {
  const urls = firstRows(list).map(({ product }) => {
    const { photo, icon } = list.look(product);
    // The address a picture asks for, so the browser gives it this very copy.
    return photo ? photoUrl(photo, "small", revision) : icon && emojiUrl(icon);
  });
  await Promise.all(Array.from(new Set(urls), ready));
}

/** In the order of the cart: what may have run out, then the cart, both by department. */
function firstRows(list: FamilyList): { product: string }[] {
  const suggestions = list.byDepartment(list.suggestions(Date.now()));
  const cart = list.byDepartment([...list.cart()].sort((a, b) => a.at - b.at));
  return [...suggestions, ...cart].flatMap(({ items }) => items).slice(0, FIRST_SCREEN);
}

async function ready(url: string | undefined) {
  if (!url) return;
  const image = new Image();
  image.src = url;
  // A photo that is not here yet gets its place taken by an icon.
  await image.decode().catch(() => {});
}
