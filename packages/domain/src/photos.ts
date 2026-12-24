/**
 * A phone makes two copies of every photo, one for the lists and one to look at closely, and the
 * original stays in its gallery. The server takes nothing bigger.
 */
export const PHOTO_SIZES = {
  small: { side: 200, bytes: 60_000 },
  full: { side: 1280, bytes: 500_000 },
} as const;
export type PhotoSize = keyof typeof PHOTO_SIZES;

export function isPhotoSize(size: string): size is PhotoSize {
  return Object.hasOwn(PHOTO_SIZES, size);
}

export function isPhotoId(value: string): boolean {
  return /^[0-9a-f]{32}$/.test(value);
}
