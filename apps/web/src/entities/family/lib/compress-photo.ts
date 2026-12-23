import { PHOTO_SIZES, type PhotoSize } from "@avoska/domain";

/** The first quality is almost always enough, the others are for very detailed pictures. */
const QUALITIES = [0.7, 0.5, 0.3];

/** Makes the two copies the family needs: a square one for the lists and a big one to look at. */
export async function compressPhoto(file: Blob): Promise<Record<PhotoSize, Blob>> {
  const image = await createImageBitmap(file);
  try {
    const { width, height } = image;
    const side = Math.min(width, height);
    const scale = Math.min(1, PHOTO_SIZES.full.side / Math.max(width, height));
    const full = draw(image, 0, 0, width, height, width * scale, height * scale);
    // From the big copy, not from the photo: a picture shrunk in two steps looks cleaner.
    const [x, y, cut] = [(width - side) / 2, (height - side) / 2, side].map((v) => v * scale);
    const target = Math.min(PHOTO_SIZES.small.side, side * scale);
    const small = draw(full, x ?? 0, y ?? 0, cut ?? 0, cut ?? 0, target, target);
    return { full: await encode(full, "full"), small: await encode(small, "small") };
  } finally {
    image.close();
  }
}

function draw(
  source: CanvasImageSource,
  x: number,
  y: number,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("There is no canvas");
  // A picture from the gallery may be transparent, and JPEG would make it black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, x, y, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function encode(canvas: HTMLCanvasElement, size: PhotoSize): Promise<Blob> {
  for (const quality of QUALITIES) {
    let blob = await toBlob(canvas, "image/webp", quality);
    // Safari cannot write WebP and silently gives PNG.
    if (blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", quality);
    if (blob.size <= PHOTO_SIZES[size].bytes) return blob;
  }
  throw new Error("The photo stays too big");
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The photo cannot be saved"))),
      type,
      quality,
    );
  });
}
