import { expect, test } from "bun:test";
import { parseEntry } from "./parse-entry";

test.each([
  ["молоко", { name: "молоко" }],
  ["молоко 2 л", { name: "молоко", qty: 2, unit: "l" }],
  ["кофе Lavazza в зёрнах 2 уп", { name: "кофе Lavazza в зёрнах", qty: 2, unit: "pack" }],
  ["помидоры, 0,5кг", { name: "помидоры", qty: 0.5, unit: "kg" }],
  ["лимоны 3", { name: "лимоны", qty: 3 }],
  ["2 кг картошки", { name: "картошки", qty: 2, unit: "kg" }],
  ["  вишня   300  г. ", { name: "вишня", qty: 300, unit: "g" }],
] as const)("%s", (text, entry) => {
  expect(parseEntry(text)).toEqual(entry);
});

test("pasted text does not hang the app", () => {
  const start = performance.now();
  parseEntry(`a${",".repeat(100_000)}x`);
  expect(performance.now() - start).toBeLessThan(100);
});

test.each(["7 Days круассан", "Кофе 3 в 1", "Молоко 3,2%", "соль 0", "рис 100000", "12"])(
  "%s stays a name",
  (text) => {
    expect(parseEntry(text)).toEqual({ name: text });
  },
);
