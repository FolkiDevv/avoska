/** Units as they are stored. The interface shows them in Russian. */
export const UNITS = ["pc", "pack", "kg", "g", "l", "ml"] as const;
export type Unit = (typeof UNITS)[number];

export type Quantity = { qty: number; unit: Unit };

export const MAX_QTY = 9999;

export function isUnit(value: unknown): value is Unit {
  return UNITS.some((unit) => unit === value);
}

export function isQty(value: unknown): value is number {
  return typeof value === "number" && value > 0 && value <= MAX_QTY;
}

const STEP: Record<Unit, number> = { pc: 1, pack: 1, kg: 0.5, g: 100, l: 1, ml: 100 };
/** From ten pieces on, a tap moves to the next five: eggs go 10, 15, 20. */
const MANY = 10;
const FIVE = 5;

export function increase({ qty, unit }: Quantity): Quantity {
  const next =
    unit === "pc" && qty >= MANY ? (Math.floor(qty / FIVE) + 1) * FIVE : qty + STEP[unit];
  return { qty: round(Math.min(MAX_QTY, next)), unit };
}

/** Returns the same quantity when there is nothing left to take away. */
export function decrease({ qty, unit }: Quantity): Quantity {
  const next = unit === "pc" && qty > MANY ? (Math.ceil(qty / FIVE) - 1) * FIVE : qty - STEP[unit];
  return { qty: next > 0 ? round(next) : qty, unit };
}

const SMALL: Partial<Record<Unit, { base: Unit; typical: number }>> = {
  g: { base: "kg", typical: 500 },
  ml: { base: "l", typical: 500 },
};

/** Switches the unit and keeps the amount where the two units can be compared. */
export function convert(from: Quantity, unit: Unit): Quantity {
  if (unit === from.unit) return from;
  const smallFrom = SMALL[from.unit];
  const smallTo = SMALL[unit];
  if (smallTo) {
    const qty = from.unit === smallTo.base ? from.qty * 1000 : smallTo.typical;
    return { qty: round(Math.min(MAX_QTY, qty)), unit };
  }
  if (smallFrom) return { qty: unit === smallFrom.base ? round(from.qty / 1000) : 1, unit };
  // Pieces and packs come whole, weight and volume do not.
  const whole = unit === "pc" || unit === "pack";
  return { qty: whole ? Math.max(1, Math.round(from.qty)) : from.qty, unit };
}

/** Brings grams to kilograms and millilitres to litres, so purchases can be compared. */
export function toBase({ qty, unit }: Quantity): Quantity {
  const small = SMALL[unit];
  return small ? { qty: qty / 1000, unit: small.base } : { qty, unit };
}

/** Keeps grams of a kilogram. A tiny quantity stays above zero. */
function round(qty: number): number {
  return Math.max(1, Math.round(qty * 1000)) / 1000;
}
