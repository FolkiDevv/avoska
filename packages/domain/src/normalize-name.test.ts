import { expect, test } from "bun:test";
import { normalizeName } from "./normalize-name";

test("ignores case, extra spaces and the letter ё", () => {
  expect(normalizeName("  Мёд   Липовый ")).toBe("мед липовый");
});
