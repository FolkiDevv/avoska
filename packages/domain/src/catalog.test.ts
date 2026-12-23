import { expect, test } from "bun:test";
import { iconsOf, recognize, usualQuantity } from "./catalog";
import { DEFAULT_DEPARTMENTS } from "./departments";

test.each([
  ["Яблочный сок", "drink"],
  ["Лимонад", "drink"],
  ["Лимон", "veg"],
  ["Зубная паста", "home"],
  ["Паста", "dry"],
  ["Томатная паста", "dry"],
  ["Сливочное масло", "milk"],
  ["Подсолнечное масло", "dry"],
  ["Куриные яйца", "milk"],
  ["Куриная грудка", "meat"],
  ["Сёмга", "fish"],
  ["Замороженные овощи", "ice"],
  ["Молочный шоколад", "sweet"],
  ["Чай с лимоном", "drink"],
  ["Корм для кошек", "pets"],
  ["Чёрный хлеб", "bread"],
  ["Мёд", "dry"],
  ["Рис", "dry"],
  ["Пакеты для мусора", "home"],
  ["Пакетированный чай", "drink"],
])("%s is in %s", (name, department) => {
  expect(recognize(name).department).toBe(department);
});

test("an unknown product gets no guess", () => {
  expect(recognize("Фигурка")).toEqual({});
  expect(usualQuantity({})).toEqual({ qty: 1, unit: "pc" });
});

test("the brand does not change what the product is", () => {
  expect(recognize("Кофе", "с молоком")).toEqual({ icon: "hot_beverage", department: "drink" });
  expect(recognize("Сыр", "для пиццы").department).toBe("milk");
  expect(recognize("Клубника", "замороженная")).toEqual({ icon: "strawberry", department: "ice" });
  expect(recognize("Neskafe", "кофе")).toEqual({ icon: "hot_beverage", department: "drink" });
});

test("the first quantity fits the product", () => {
  expect(usualQuantity(recognize("Кефир"))).toEqual({ qty: 1, unit: "l" });
  expect(usualQuantity(recognize("Яйца"))).toEqual({ qty: 10, unit: "pc" });
  expect(usualQuantity(recognize("Клубника"))).toEqual({ qty: 1, unit: "kg" });
  expect(usualQuantity(recognize("Гречка"))).toEqual({ qty: 1, unit: "pack" });
});

test("every rule leads to a starting department", () => {
  const known = new Set(DEFAULT_DEPARTMENTS.map(({ id }) => id));
  expect(known.size).toBe(DEFAULT_DEPARTMENTS.length);
  for (const { id } of DEFAULT_DEPARTMENTS) expect(iconsOf(id)).not.toBeEmpty();
});
