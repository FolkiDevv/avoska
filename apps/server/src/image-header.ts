type ImageHeader = { type: "image/webp" | "image/jpeg"; width: number; height: number };

/**
 * Reads the kind and the size of a picture from its first bytes. Phones send only these two kinds,
 * and everything else, SVG with scripts included, is not a picture for this server.
 */
export function readImageHeader(bytes: Uint8Array): ImageHeader | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    return webp(view) ?? jpeg(view);
  } catch (error) {
    // The file ends before its header does.
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function webp(view: DataView): ImageHeader | null {
  if (text(view, 0) !== "RIFF" || text(view, 8) !== "WEBP") return null;
  const type = "image/webp";
  switch (text(view, 12)) {
    case "VP8 ": {
      const isKeyFrame = view.getUint16(23) === 0x9d01 && view.getUint8(25) === 0x2a;
      if (!isKeyFrame) return null;
      const width = view.getUint16(26, true) & 0x3fff;
      return { type, width, height: view.getUint16(28, true) & 0x3fff };
    }
    case "VP8L": {
      if (view.getUint8(20) !== 0x2f) return null;
      const bits = view.getUint32(21, true);
      return { type, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    case "VP8X": {
      const isAnimated = (view.getUint8(20) & 0b10) !== 0;
      if (isAnimated) return null;
      const width = (view.getUint32(24, true) & 0xffffff) + 1;
      return { type, width, height: (view.getUint32(26, true) >>> 8) + 1 };
    }
    default:
      return null;
  }
}

function jpeg(view: DataView): ImageHeader | null {
  if (view.getUint16(0) !== 0xffd8) return null;
  let offset = 2;
  // Browsers put only sections with a length before the frame. Anything else could make this code
  // see another frame than a decoder does.
  while (view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1);
    const length = view.getUint16(offset + 2);
    const isTable = marker === 0xc4 || marker === 0xdb || marker === 0xdd;
    const isNote = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = view.getUint16(offset + 5);
      return { type: "image/jpeg", width: view.getUint16(offset + 7), height };
    }
    if (length < 2 || !(isTable || isNote)) return null;
    offset += 2 + length;
  }
  return null;
}

function text(view: DataView, offset: number): string {
  return String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(offset + i)));
}
