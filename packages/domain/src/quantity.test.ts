import { expect, test } from "bun:test";
import { convert, decrease, increase, type Quantity, type Unit } from "./quantity";

const q = (qty: number, unit: Unit): Quantity => ({ qty, unit });

test("steps fit the unit", () => {
  expect(increase(q(1, "pc"))).toEqual(q(2, "pc"));
  expect(increase(q(12, "pc"))).toEqual(q(15, "pc"));
  expect(decrease(q(12, "pc"))).toEqual(q(10, "pc"));
  expect(decrease(q(10, "pc"))).toEqual(q(9, "pc"));
  expect(increase(q(1, "kg"))).toEqual(q(1.5, "kg"));
  expect(decrease(q(300, "g"))).toEqual(q(200, "g"));
});

test("a quantity never reaches zero", () => {
  expect(decrease(q(1, "pc"))).toEqual(q(1, "pc"));
  expect(decrease(q(0.5, "kg"))).toEqual(q(0.5, "kg"));
  expect(convert(q(0.4, "g"), "kg")).toEqual(q(0.001, "kg"));
  expect(decrease(q(0.5004, "kg"))).toEqual(q(0.001, "kg"));
});

test("changing the unit keeps a comparable amount", () => {
  expect(convert(q(1.5, "kg"), "g")).toEqual(q(1500, "g"));
  expect(convert(q(750, "ml"), "l")).toEqual(q(0.75, "l"));
  expect(convert(q(2, "pc"), "g")).toEqual(q(500, "g"));
  expect(convert(q(300, "g"), "pc")).toEqual(q(1, "pc"));
  expect(convert(q(0.4, "kg"), "pack")).toEqual(q(1, "pack"));
});
