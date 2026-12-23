import { expect, test } from "bun:test";
import { DAY } from "./calendar";
import { forecast, type PastPurchase } from "./forecast";

const START = new Date(2026, 0, 1, 12).getTime();
const day = (n: number) => START + n * DAY;

/** A person noticed that the product had run out on the day of the purchase. */
const bought = (n: number, qty = 1, more: Partial<PastPurchase> = {}): PastPurchase => ({
  qty,
  unit: "l",
  at: day(n),
  neededAt: day(n),
  suggested: false,
  ...more,
});
const every = (step: number, count: number, qty = 1) =>
  Array.from({ length: count }, (_, i) => bought(i * step, qty));

test("needs four purchases", () => {
  expect(forecast([], [], START)).toEqual({ state: "few", count: 0 });
  expect(forecast(every(4, 3), [], day(12))).toEqual({ state: "few", count: 3 });
});

test("counts how long a unit lasts, not only the days between purchases", () => {
  const history = [bought(0, 2), bought(4, 2), bought(8, 1), bought(10, 2)];
  const result = forecast(history, [], day(12));
  expect(result).toMatchObject({ state: "ready", lasts: 4, due: false });
  expect(forecast(history, [], day(13))).toMatchObject({ due: true });
});

test("a product runs out when it gets into the cart, not when it is bought", () => {
  const history = [0, 6, 12, 18].map((n) => bought(n, 1, { neededAt: day(n - 2) }));
  expect(forecast(history, [], day(18))).toMatchObject({ lasts: 4 });
});

test("everyday purchases are due on the day itself", () => {
  expect(forecast(every(1, 5), [], day(4))).toMatchObject({ lasts: 1, due: false });
  expect(forecast(every(1, 5), [], day(5))).toMatchObject({ due: true });
  expect(forecast(every(3, 5), [], day(14))).toMatchObject({ lasts: 3, due: true });
});

test("an uneven rhythm gives no forecast", () => {
  const history = [0, 2, 12, 14, 30].map((n) => bought(n));
  expect(forecast(history, [], day(40))).toEqual({ state: "irregular", count: 5 });
});

test("suggested purchases do not shorten the interval", () => {
  const suggested = [15, 18, 21].map((n) => bought(n, 1, { neededAt: day(n), suggested: true }));
  expect(forecast([...every(4, 4), ...suggested], [], day(21))).toMatchObject({ lasts: 4 });
});

test("'still have it' moves the date by three days or a quarter of the interval", () => {
  expect(forecast(every(4, 5), [day(19)], day(19))).toMatchObject({
    runsOutAt: day(22),
    due: false,
  });
  expect(forecast(every(40, 5), [day(199)], day(199))).toMatchObject({ runsOutAt: day(209) });
});

test("purchases of one day count as one, grams and kilograms add up", () => {
  const history = [
    ...[0, 5, 10].map((n) => bought(n, 1, { unit: "kg" })),
    bought(15, 500, { unit: "g" }),
    bought(15.1, 0.5, { unit: "kg" }),
  ];
  expect(forecast(history, [], day(15))).toMatchObject({ state: "ready", count: 4, lasts: 5 });
});

test("a purchase without a quantity is left out", () => {
  expect(forecast(every(4, 5, 0), [], day(20))).toEqual({ state: "few", count: 0 });
});

test("intervals in another unit are left out", () => {
  const history = [...every(4, 4), ...[16, 20].map((n) => bought(n, 1, { unit: "pc" }))];
  expect(forecast(history, [], day(20))).toMatchObject({ state: "irregular" });
});
