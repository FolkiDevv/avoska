const PATHS = {
  back: "M15 5l-7 7 7 7",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z",
  cart: "M3 9.5h18l-2 10.5H5zM8 9.5l3-6M16 9.5l-3-6",
  check: "M5 12.5 10 17.5 19.5 7",
  close: "M5 5l14 14M19 5 5 19",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  down: "M6 9l6 6 6-6",
  minus: "M5 12h14",
  next: "M9 5l7 7-7 7",
  offline:
    "M9.6 5.6A6 6 0 0 1 17.8 10.5 4.3 4.3 0 0 1 20.4 17M16.6 19H7a4.6 4.6 0 0 1-.7-9.1A6 6 0 0 1 6.8 8.6M4 4l16.5 16.5",
  plus: "M12 5v14M5 12h14",
  shelf: "M3 11h18M3 20h18M5.5 11V5.5h5V11M14 11V4h4.5v7M5.5 20v-5h4v5M13 20v-6h5.5v6",
  sync: "M4 11a8 8 0 0 1 14.2-4l2.3 2.3M20.5 4v5.3h-5.3M20 13a8 8 0 0 1-14.2 4l-2.3-2.3M3.5 20v-5.3h5.3",
  up: "M6 15l6-6 6 6",
  zoom: "M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7",
};

const THIN = new Set<string>(["cart", "shelf", "camera", "copy"]);

export function LineIcon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="line-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} strokeWidth={THIN.has(name) ? 1.9 : 2.6} />
    </svg>
  );
}
