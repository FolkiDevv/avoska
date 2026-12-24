const MAX_SCALE = 5;
const TAP_SCALE = 2.5;
const DOUBLE_TAP = 300;
const NEAR = 30;
/** A finger trembles this much without any intention to move the picture. */
const STILL = 8;
/** How far a picture flies after a quick finger, in milliseconds of its speed. */
const FLIGHT = 140;
const SETTLE = "transform 0.28s cubic-bezier(0.2, 0.8, 0.3, 1)";
const FLICK = 0.5;
const ENOUGH = 0.18;

type Point = { x: number; y: number };
type Handlers = {
  /** The picture has its usual size and a finger pulls it down. Zero means that it is back. */
  onPull: (offset: number) => void;
  onClose: () => void;
};

/** Moves a picture the way a gallery does. The frame needs `touch-action: none`. */
export function pinchZoom(frame: HTMLElement, picture: HTMLElement, handlers: Handlers) {
  const fingers = new Map<number, Point>();
  let place = { scale: 1, x: 0, y: 0 };
  /** Where the picture and the fingers were when their number changed. */
  let start = { place, center: { x: 0, y: 0 }, spread: 0 };
  let speed: Point = { x: 0, y: 0 };
  let last = { point: { x: 0, y: 0 }, time: 0 };
  let tap = { point: { x: 0, y: 0 }, time: 0 };
  let moved = false;
  let pulled = 0;

  const show = (next: typeof place, settles = false) => {
    place = next;
    picture.style.transition = settles ? SETTLE : "none";
    picture.style.transform = `translate(${place.x}px, ${place.y + pulled}px) scale(${place.scale})`;
  };

  /** The nearest place where the picture has no empty space beside it. */
  const fitted = ({ scale, x, y }: typeof place) => {
    const size = Math.min(MAX_SCALE, Math.max(1, scale));
    const room = roomAround(frame, picture, size);
    const limit = (value: number, most: number) => Math.min(most, Math.max(-most, value));
    return { scale: size, x: limit(x, room.x), y: limit(y, room.y) };
  };

  const zoomAt = (point: Point, from: typeof place, scale: number, to = point) => ({
    scale,
    x: to.x - (point.x - from.x) * (scale / from.scale),
    y: to.y - (point.y - from.y) * (scale / from.scale),
  });

  const begin = () => {
    const points = [...fingers.values()];
    start = { place, center: centerOf(points), spread: spreadOf(points) };
    speed = { x: 0, y: 0 };
    last = { point: start.center, time: 0 };
  };

  const toggle = (point: Point) =>
    show(
      fitted(place.scale > 1 ? { scale: 1, x: 0, y: 0 } : zoomAt(point, place, TAP_SCALE)),
      true,
    );

  const pointOf = ({ clientX, clientY }: MouseEvent): Point => {
    const { left, top, width, height } = frame.getBoundingClientRect();
    return { x: clientX - left - width / 2, y: clientY - top - height / 2 };
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || fingers.size === 2) return;
    frame.setPointerCapture(event.pointerId);
    moved = fingers.size > 0;
    fingers.set(event.pointerId, pointOf(event));
    if (pulled > 0) {
      // The second finger turns pulling the photo down into zooming it.
      place = { ...place, y: place.y + pulled };
      pulled = 0;
      handlers.onPull(0);
    }
    begin();
  };

  const onMove = (event: PointerEvent) => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, pointOf(event));
    const points = [...fingers.values()];
    const center = centerOf(points);
    const shift = { x: center.x - start.center.x, y: center.y - start.center.y };
    if (!moved && Math.hypot(shift.x, shift.y) < STILL) return;
    moved = true;
    const passed = event.timeStamp - last.time;
    if (last.time > 0 && passed > 0) {
      speed = { x: (center.x - last.point.x) / passed, y: (center.y - last.point.y) / passed };
    }
    last = { point: center, time: event.timeStamp };

    if (points.length === 2) {
      const scale = start.place.scale * (spreadOf(points) / start.spread);
      const soft = Math.min(MAX_SCALE * 1.2, Math.max(0.8, scale));
      show(zoomAt(start.center, start.place, soft, center));
    } else if (place.scale > 1) {
      show({ ...place, x: start.place.x + shift.x, y: start.place.y + shift.y });
    } else {
      pulled = Math.max(0, shift.y);
      show({ ...place, x: 0, y: 0 });
      handlers.onPull(pulled);
    }
  };

  const onUp = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size > 0) {
      begin();
      return;
    }
    if (!moved) {
      const point = pointOf(event);
      const isNear = Math.hypot(point.x - tap.point.x, point.y - tap.point.y) < NEAR;
      const isSecond = event.timeStamp - tap.time < DOUBLE_TAP && isNear;
      if (event.pointerType === "mouse" || isSecond) toggle(point);
      tap = { point, time: isSecond ? 0 : event.timeStamp };
      return;
    }
    const isStopped = event.timeStamp - last.time > 80;
    if (pulled > 0) {
      const isFlick = !isStopped && speed.y > FLICK;
      if (event.type === "pointerup" && (isFlick || pulled > frame.offsetHeight * ENOUGH)) {
        handlers.onClose();
        return;
      }
      pulled = 0;
      handlers.onPull(0);
    }
    const flight = isStopped ? 0 : FLIGHT;
    const next = { ...place, x: place.x + speed.x * flight, y: place.y + speed.y * flight };
    show(fitted(next), true);
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const scale = Math.min(MAX_SCALE, Math.max(1, place.scale * Math.exp(-event.deltaY / 200)));
    show(fitted(zoomAt(pointOf(event), place, scale)));
  };

  // Enter and Space come as a click without a pointer.
  const onClick = ({ detail }: MouseEvent) => {
    if (detail === 0) toggle({ x: 0, y: 0 });
  };

  const events = new AbortController();
  const { signal } = events;
  frame.addEventListener("pointerdown", onDown, { signal });
  frame.addEventListener("pointermove", onMove, { signal });
  frame.addEventListener("pointerup", onUp, { signal });
  frame.addEventListener("pointercancel", onUp, { signal });
  frame.addEventListener("wheel", onWheel, { signal, passive: false });
  frame.addEventListener("click", onClick, { signal });
  return () => events.abort();
}

/** How far the picture may move from the middle before its edge comes into sight. */
function roomAround(frame: HTMLElement, picture: HTMLElement, scale: number): Point {
  const { offsetWidth: width, offsetHeight: height } = frame;
  const image = picture.querySelector<HTMLImageElement>("img:last-of-type");
  const ratio = image?.naturalHeight ? image.naturalWidth / image.naturalHeight : 1;
  const shown = { width: Math.min(width, height * ratio), height: Math.min(height, width / ratio) };
  return {
    x: Math.max(0, (shown.width * scale - width) / 2),
    y: Math.max(0, (shown.height * scale - height) / 2),
  };
}

function centerOf(points: Point[]): Point {
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

function spreadOf([a, b]: Point[]): number {
  return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
}
