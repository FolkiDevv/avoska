import { expect, test } from "bun:test";
import { iconsOf, recognize, usualQuantity } from "./catalog";
import { DEFAULT_DEPARTMENTS } from "./departments";
import { splitName } from "./product-name";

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

test.each([
  ["Колбаса", "boiled_sausage", "meat"],
  ["Колбаса варёно-копчёная", "smoked_sausage", "meat"],
  ["Сырокопчёная колбаса", "smoked_sausage", "meat"],
  ["Колбаса салями", "smoked_sausage", "meat"],
  ["Сыр колбасный копчёный", "cheese_wedge", "milk"],
  ["Куриные сосиски", "frankfurters", "meat"],
  ["Фарш куриный", "minced_meat", "meat"],
  ["Огурцы", "cucumber", "veg"],
  ["Огурцы солёные", "pickled_cucumbers", "dry"],
  ["Малосольные огурцы", "pickled_cucumbers", "dry"],
  ["Помидоры маринованные", "pickled_tomatoes", "dry"],
  ["Томаты в собственном соку", "pickled_tomatoes", "dry"],
  ["Томатный сок в банке", "beverage_box", "drink"],
  ["Томатная паста", "canned_food", "dry"],
  ["Капуста", "cabbage", "veg"],
  ["Капуста квашеная", "sauerkraut", "dry"],
  ["Солёная капуста", "sauerkraut", "dry"],
  ["Цветная капуста", "leafy_green", "veg"],
  ["Грибы маринованные", "pickled_mushrooms", "dry"],
  ["Кабачки", "zucchini", "veg"],
  ["Кабачковая икра", "squash_caviar", "dry"],
  ["Грибная икра", "squash_caviar", "dry"],
  ["Красная икра", "red_caviar", "fish"],
  ["Блины с икрой", "pancakes", "ice"],
  ["Вареники с квашеной капустой", "dumpling", "ice"],
  ["Булочка со сгущёнкой", "croissant", "bread"],
  ["Морская капуста", "leafy_green", "veg"],
  ["Тунец", "fish", "fish"],
  ["Тунец консервированный", "canned_fish", "dry"],
  ["Корм рыбный в банке", "paw_prints", "pets"],
  ["Молоко сгущённое", "condensed_milk", "dry"],
  ["Вафли со сгущёнкой", "waffle", "sweet"],
  ["Зелёный горошек", "canned_peas", "dry"],
  ["Горошек замороженный", "pea_pod", "ice"],
  ["Горох", "dried_peas", "dry"],
  ["Гороховый суп", "pot_of_food", "dry"],
  ["Кукуруза в банке", "canned_corn", "dry"],
  ["Свёкла варёная", "beetroot", "veg"],
  ["Гречка ядрица", "buckwheat", "dry"],
  ["Греческий йогурт", "bowl_with_spoon", "milk"],
  ["Греческий салат", "leafy_green", "veg"],
  ["Пшено", "millet", "dry"],
  ["Пшеничный хлеб", "bread", "bread"],
  ["Пшеничная мука", "flour", "dry"],
  ["Слив", "plum", "veg"],
  ["Сливок", "glass_of_milk", "milk"],
  ["Сливочный сыр", "cheese_wedge", "milk"],
  ["Творожный сыр", "cheese_wedge", "milk"],
  ["Зелёные яблоки", "red_apple", "veg"],
  ["Зелень", "herbs", "veg"],
])("%s looks like %s", (text, icon, department) => {
  const { name, kind } = splitName(text);
  expect(recognize(name, kind)).toEqual({ icon, department });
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
  expect(usualQuantity(recognize("Колбаса"))).toEqual({ qty: 1, unit: "pack" });
  expect(usualQuantity(recognize("Капуста"))).toEqual({ qty: 1, unit: "pc" });
});

test("every rule leads to a starting department", () => {
  const known = new Set(DEFAULT_DEPARTMENTS.map(({ id }) => id));
  expect(known.size).toBe(DEFAULT_DEPARTMENTS.length);
  for (const { id } of DEFAULT_DEPARTMENTS) expect(iconsOf(id)).not.toBeEmpty();
});
