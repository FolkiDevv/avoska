import { expect, test } from "bun:test";
import { fullName, nameKey, splitName } from "./product-name";

test.each([
  ["кофе Jacobs, тёмная обжарка", "Кофе", "Jacobs, тёмная обжарка"],
  ["туалетная бумага Zewa", "Туалетная бумага", "Zewa"],
  ["кофе,Jacobs", "Кофе", "Jacobs"],
  ["молоко 3,2%", "Молоко", "3,2%"],
  ["яйца", "Яйца", ""],
  ["сырники", "Сырники", ""],
  ["крем для рук Nivea", "Крем для рук", "Nivea"],
  ["Coca-Cola", "Coca-Cola", ""],
])("%s", (text, name, kind) => {
  expect(splitName(text)).toEqual({ name, kind });
});

test("names the family uses come first, the longest one wins", () => {
  expect(splitName("паста перечная острая", ["Паста", "Паста перечная"])).toEqual({
    name: "Паста перечная",
    kind: "острая",
  });
});

test("case, quotes and commas do not make a new product", () => {
  expect(nameKey("Кофе «Jacobs», тёмная")).toBe(nameKey("кофе jacobs темная"));
  expect(fullName({ name: "Соль", kind: "" })).toBe("Соль");
});
