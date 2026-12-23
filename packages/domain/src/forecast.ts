import { DAY, daysBetween, startOfDay } from "./calendar";
import { isQty, type Quantity, toBase } from "./quantity";

/** The part of a purchase that the forecast learns from. */
export type PastPurchase = Quantity & {
  /** When it was bought. */
  at: number;
  /** When it got into the cart. That is the moment the previous purchase ran out. */
  neededAt: number;
  /** True when the app suggested it, so nobody said that the product had run out. */
  suggested: boolean;
};

export type Forecast =
  | { state: "few"; count: number }
  | { state: "irregular"; count: number }
  | {
      state: "ready";
      count: number;
      /** How many days the last purchase usually lasts. */
      lasts: number;
      runsOutAt: number;
      /** True when it is time to put the product into the cart. */
      due: boolean;
    };

const MIN_PURCHASES = 4;
const INTERVALS = 6;
/** The rhythm is even while the longest interval is at most twice the shortest. */
const MAX_SPREAD = 2;

/**
 * Predicts when a product runs out: the median time one unit lasted, times the last quantity.
 *
 * It learns only from what people did. A suggested purchase comes a little early, so learning from
 * it would shorten the interval again and again. `snoozes` are the moments of "Ещё есть".
 */
export function forecast(
  purchases: readonly PastPurchase[],
  snoozes: readonly number[],
  now: number,
): Forecast {
  const days = joinDays(purchases);
  const count = days.length;
  const last = days.at(-1);
  if (!last || count < MIN_PURCHASES) return { state: "few", count };

  const lasted: number[] = [];
  for (const [i, bought] of days.entries()) {
    const next = days[i + 1];
    if (!next || bought.unit !== last.unit) continue;
    const answered = () => snoozes.some((at) => at > bought.at && at <= next.at);
    if (next.suggested && !answered()) continue;
    const interval = (next.neededAt - bought.at) / DAY;
    if (interval >= 0.5) lasted.push(interval / bought.qty);
  }

  const recent = lasted.slice(-INTERVALS).sort((a, b) => a - b);
  const [shortest = 0] = recent;
  const longest = recent.at(-1) ?? 0;
  if (recent.length < MIN_PURCHASES - 1 || longest > shortest * MAX_SPREAD) {
    return { state: "irregular", count };
  }

  const span = median(recent) * last.qty;
  let runsOutAt = last.at + span * DAY;
  for (const at of snoozes) {
    if (at > last.at) runsOutAt = Math.max(runsOutAt, at + Math.max(3, span / 4) * DAY);
  }
  const lasts = Math.max(1, Math.round(span));
  // Things bought every day or two appear on the day itself, the rest a day earlier.
  const early = lasts >= 3 ? 1 : 0;
  return {
    state: "ready",
    count,
    lasts,
    runsOutAt,
    due: daysBetween(now, runsOutAt) <= early,
  };
}

/** Joins purchases of one day: two packs bought by two people last as long as one bigger pack. */
function joinDays(purchases: readonly PastPurchase[]): PastPurchase[] {
  const days: PastPurchase[] = [];
  const valid = purchases.filter(({ qty }) => isQty(qty));
  for (const purchase of valid.sort((a, b) => a.at - b.at)) {
    const bought = { ...purchase, ...toBase(purchase) };
    const day = days.at(-1);
    if (day && day.unit === bought.unit && startOfDay(day.at) === startOfDay(bought.at)) {
      day.qty += bought.qty;
      day.neededAt = Math.min(day.neededAt, bought.neededAt);
      day.suggested &&= bought.suggested;
    } else {
      days.push(bought);
    }
  }
  return days;
}

function median(sorted: readonly number[]): number {
  const middle = (sorted.length - 1) / 2;
  return ((sorted[Math.floor(middle)] ?? 0) + (sorted[Math.ceil(middle)] ?? 0)) / 2;
}
