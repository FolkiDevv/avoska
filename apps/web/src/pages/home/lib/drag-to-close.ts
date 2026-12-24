/** Faster than this, in pixels per millisecond, a sheet closes from any height. */
const FLICK = 0.5;
const ENOUGH = 0.35;

type Handlers = {
  /** The part of the sheet that scrolls. While it is scrolled down, a finger scrolls it back. */
  scroller: HTMLElement;
  onMove: (offset: number) => void;
  /** `velocity` is in pixels per millisecond, `close` tells if the sheet should go. */
  onEnd: (offset: number, velocity: number, close: boolean) => void;
};

/** Lets a finger pull a sheet down, as in native apps. Returns the function that stops it. */
export function dragToClose(sheet: HTMLElement, { scroller, onMove, onEnd }: Handlers) {
  let start: { x: number; y: number } | undefined;
  let dragging = false;
  let last = { y: 0, time: 0 };
  let velocity = 0;

  const begin = ({ touches, target }: TouchEvent) => {
    const touch = touches[0];
    const typing = target instanceof HTMLInputElement;
    start = touches.length === 1 && touch && !typing ? point(touch) : undefined;
    dragging = false;
    velocity = 0;
  };

  const move = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!start || !touch) return;
    const { x, y } = point(touch);
    if (!dragging) {
      const inside = event.target instanceof Node && scroller.contains(event.target);
      const pullsDown = y > start.y && y - start.y > Math.abs(x - start.x);
      if (!pullsDown || (inside && scroller.scrollTop > 0) || !event.cancelable) {
        start = undefined;
        return;
      }
      dragging = true;
      start = { x, y };
      last = { y, time: event.timeStamp };
    }
    // The finger moves the sheet, so the page must not scroll.
    event.preventDefault();
    const passed = event.timeStamp - last.time;
    if (passed > 0) velocity = 0.6 * ((y - last.y) / passed) + 0.4 * velocity;
    last = { y, time: event.timeStamp };
    onMove(Math.max(0, y - start.y));
  };

  const end = ({ timeStamp }: TouchEvent) => {
    if (!start || !dragging) return;
    const offset = Math.max(0, last.y - start.y);
    const speed = timeStamp - last.time > 80 ? 0 : velocity;
    start = undefined;
    dragging = false;
    onEnd(offset, speed, speed > FLICK || (speed >= 0 && offset > sheet.offsetHeight * ENOUGH));
  };

  sheet.addEventListener("touchstart", begin, { passive: true });
  sheet.addEventListener("touchmove", move, { passive: false });
  sheet.addEventListener("touchend", end);
  sheet.addEventListener("touchcancel", end);
  return () => {
    sheet.removeEventListener("touchstart", begin);
    sheet.removeEventListener("touchmove", move);
    sheet.removeEventListener("touchend", end);
    sheet.removeEventListener("touchcancel", end);
  };
}

function point({ clientX, clientY }: Touch) {
  return { x: clientX, y: clientY };
}
