import qrcode from "qrcode-generator";

const MARGIN = 4;

/** It is needed once in a while, so its code loads separately. */
export function QrCode({ text }: { text: string }) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = "";
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  }
  const size = count + 2 * MARGIN;
  return (
    <svg
      viewBox={`${-MARGIN} ${-MARGIN} ${size} ${size}`}
      role="img"
      aria-label="QR-код приглашения"
      shapeRendering="crispEdges"
    >
      <path d={path} />
    </svg>
  );
}
