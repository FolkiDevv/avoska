import { describe, expect, test } from "bun:test";
import * as Y from "yjs";
import { DAY } from "./calendar";
import { FamilyList } from "./family-list";
import {
  addAgain,
  addDraft,
  allowSuggestions,
  buy,
  forgetPurchase,
  interpret,
  moveDepartment,
  removeDepartment,
  removeFromCart,
  renameProduct,
  saveDepartment,
  setAnyKind,
  setDepartment,
  setLook,
  setPerson,
  setQuantity,
  snooze,
  switchKind,
} from "./list-edits";

const NOON = new Date(2026, 0, 1, 12).getTime();
const at = (day: number, member = "anya") => ({ member, now: NOON + day * DAY });

function add(list: FamilyList, text: string, author = at(0)): string {
  const draft = interpret(list, text);
  if (!draft) throw new Error(`Nothing to add: ${text}`);
  return addDraft(list, draft, author);
}

function buyIt(list: FamilyList, product: string, author = at(0)) {
  const item =
    list.inCart(product) ?? list.suggestions(author.now).find((s) => s.product === product);
  if (!item) throw new Error(`Not in the cart: ${product}`);
  return buy(list, item, author);
}

/** Two phones of one family. `sync` is the moment when both get a network. */
function family() {
  const [a, b] = [new FamilyList(new Y.Doc()), new FamilyList(new Y.Doc())];
  const sync = () => {
    const [fromA, fromB] = [a, b].map(({ doc }) => Y.encodeStateAsUpdate(doc));
    if (fromA && fromB) {
      Y.applyUpdate(b.doc, fromA);
      Y.applyUpdate(a.doc, fromB);
    }
    expect(screen(a)).toEqual(screen(b));
  };
  return { a, b, sync };
}

const cart = (list: FamilyList) =>
  list.cart().map(({ product, qty, unit }) => {
    const { name, kind } = list.name(product);
    return `${[name, kind].filter(Boolean).join(" ")} ${qty} ${unit}`;
  });
const shelf = (list: FamilyList) => list.shelf().map(({ product }) => list.name(product).name);
const screen = (list: FamilyList) => ({
  cart: list.byDepartment(list.cart()),
  shelf: list.shelf(),
  suggestions: list.suggestions(NOON + 30 * DAY),
});

describe("offline edits of two phones", () => {
  test("one product added twice is one line and one purchase", () => {
    const { a, b, sync } = family();
    add(a, "соль");
    add(b, "Соль", at(0.1, "misha"));
    add(b, "вишня 2 кг", at(0.1, "misha"));
    sync();
    expect(cart(a)).toEqual(["Соль 1 pack", "Вишня 2 kg"]);
    buyIt(b, "соль", at(1, "misha"));
    buyIt(a, "соль", at(1));
    sync();
    expect(cart(a)).toEqual(["Вишня 2 kg"]);
    expect(a.history("соль")).toHaveLength(1);
    expect(a.lastPurchase("соль")).toMatchObject({ addedAt: NOON, addedBy: "anya" });
  });

  test("a purchase closes what was added before it, but not after", () => {
    const { a, b, sync } = family();
    add(a, "соль");
    buyIt(a, "соль", at(2));
    add(b, "соль", at(1, "misha"));
    sync();
    expect(cart(a)).toEqual([]);

    buyIt(b, add(b, "соль", at(3)), at(3));
    add(a, "соль", at(4));
    sync();
    expect(cart(b)).toEqual(["Соль 1 pack"]);
  });

  test("a new quantity does not bring a bought item back", () => {
    const { a, b, sync } = family();
    add(a, "молоко 1 л");
    sync();
    setQuantity(a, "молоко", { qty: 3, unit: "l" });
    buyIt(b, "молоко", at(1, "misha"));
    sync();
    expect(cart(a)).toEqual([]);
    expect(shelf(a)).toEqual(["Молоко"]);
  });

  test("different fields of one product do not overwrite each other", () => {
    const { a, b, sync } = family();
    add(a, "фигурка");
    add(b, "фигурка");
    setDepartment(a, "фигурка", "kids");
    setLook(b, "фигурка", { icon: "teddy_bear" });
    sync();
    expect(a.departmentOf("фигурка").id).toBe("kids");
    expect(a.look("фигурка")).toEqual({ icon: "teddy_bear" });
  });

  test("two products that got one name become one", () => {
    const { a, b, sync } = family();
    buyIt(a, add(a, "картошка"), at(0));
    sync();
    renameProduct(a, "картошка", { name: "Картофель", kind: "" });
    add(b, "картофель", at(1, "misha"));
    sync();
    expect(cart(a)).toEqual(["Картофель 1 kg"]);
    expect(a.shelf()).toHaveLength(1);
    buyIt(a, a.cart()[0]?.product ?? "", at(2));
    expect(a.cart()).toEqual([]);
    expect(a.shelf()).toHaveLength(1);
    expect(a.history("картофель")).toHaveLength(2);
  });

  test("one suggestion bought or refused twice counts once", () => {
    const { a, b, sync } = family();
    for (const day of [0, 4, 8, 12]) buyIt(a, add(a, "молоко 1 л", at(day)), at(day));
    sync();
    snooze(a, "молоко", NOON + 15 * DAY);
    snooze(b, "молоко", NOON + 15 * DAY);
    sync();
    expect(a.snoozes("молоко")).toHaveLength(1);
    buyIt(a, "молоко", at(18));
    buyIt(b, "молоко", at(18, "misha"));
    sync();
    expect(a.history("молоко")).toHaveLength(5);
    expect(a.lastPurchase("молоко")?.addedBy).toBeNull();
  });
});

describe("cart", () => {
  test("typing a known product with a quantity changes the line", () => {
    const { a } = family();
    add(a, "молоко");
    add(a, "молоко");
    expect(cart(a)).toEqual(["Молоко 1 l"]);
    add(a, "молоко 3");
    expect(cart(a)).toEqual(["Молоко 3 l"]);
  });

  test("the quantity of the last purchase comes first", () => {
    const { a } = family();
    buyIt(a, add(a, "сыр 300 г"), at(0));
    expect(interpret(a, "сыр")).toMatchObject({ qty: 300, unit: "g", exact: false });
    expect(interpret(a, "сыр Российский")).toMatchObject({ unit: "g" });
    addAgain(a, "сыр", at(1));
    expect(cart(a)).toEqual(["Сыр 300 g"]);
  });

  test("fresh cucumbers do not take the unit of the pickled ones", () => {
    const { a } = family();
    add(a, "огурцы солёные");
    add(a, "огурцы");
    expect(cart(a).sort()).toEqual(["Огурцы 1 kg", "Огурцы солёные 1 pack"]);
  });

  test("removing and buying can be undone", () => {
    const { a } = family();
    add(a, "лимоны 3");
    const before = a.cart();
    removeFromCart(a, "лимоны")();
    expect(a.cart()).toEqual(before);
    buyIt(a, "лимоны", at(1))();
    expect(a.cart()).toEqual(before);
    expect(a.shelf()).toEqual([]);
  });

  test("undo keeps what another person has done since then", () => {
    const { a, b, sync } = family();
    add(a, "лимоны 3");
    const undo = setQuantity(a, "лимоны", { qty: 5, unit: "pc" });
    sync();
    setQuantity(b, "лимоны", { qty: 9, unit: "pc" });
    sync();
    undo();
    expect(cart(a)).toEqual(["Лимоны 9 pc"]);
  });

  test("a phone with a slow clock can add right after a purchase", () => {
    const { a } = family();
    buyIt(a, add(a, "соль", at(5)), at(5));
    add(a, "соль", at(1));
    expect(cart(a)).toEqual(["Соль 1 pack"]);
  });

  test("a deleted purchase does not bring its line back", () => {
    const { a, b, sync } = family();
    add(b, "соль", at(1));
    buyIt(a, add(a, "соль"), at(2));
    sync();
    forgetPurchase(a, a.lastPurchase("соль")?.id ?? "");
    expect(a.cart()).toEqual([]);
    expect(a.shelf()).toEqual([]);
  });
});

describe("products", () => {
  test("a new name keeps the history, the old one is free again", () => {
    const { a } = family();
    const product = add(a, "кофе Jacobs");
    buyIt(a, product);
    expect(renameProduct(a, product, { name: "Кофе", kind: "Jacobs Monarch" })).toBe(true);
    expect(a.name(product).kind).toBe("Jacobs Monarch");
    const other = add(a, "кофе Jacobs", at(1));
    expect(other).not.toBe(product);
    expect(renameProduct(a, other, { name: "кофе", kind: "jacobs monarch" })).toBe(false);
  });

  test("another brand is another product and keeps the department", () => {
    const { a } = family();
    const plain = add(a, "кофе 2 уп");
    setDepartment(a, plain, "dry");
    const paulig = switchKind(a, plain, "Paulig", at(0));
    expect(cart(a)).toEqual(["Кофе Paulig 2 pack"]);
    expect(a.departmentOf(paulig).id).toBe("dry");
    expect(switchKind(a, paulig, "", at(0))).toBe(plain);
    expect(cart(a)).toEqual(["Кофе 2 pack"]);
  });

  test("brands stand together inside a department", () => {
    const { a } = family();
    for (const [i, text] of ["кофе Jacobs", "чай", "кофе Lavazza", "лимоны"].entries()) {
      add(a, text, at(i));
    }
    const groups = a.byDepartment(a.cart());
    expect(groups.map(({ department }) => department.id)).toEqual(["veg", "drink"]);
    expect(groups[1]?.items.map(({ product }) => a.name(product).name)).toEqual([
      "Кофе",
      "Кофе",
      "Чай",
    ]);
  });
});

describe("suggestions", () => {
  const milk = (brands = ["", "", "", ""]) => {
    const { a } = family();
    for (const [i, brand] of brands.entries()) {
      buyIt(a, add(a, `молоко ${brand} 1 л`, at(i * 4)), at(i * 4));
    }
    const names = (day: number) =>
      a.suggestions(NOON + day * DAY).map(({ product }) => a.name(product).name);
    return { a, names };
  };

  test("appear a day early and leave when the product is in the cart", () => {
    const { a, names } = milk();
    expect(names(14)).toEqual([]);
    expect(names(15)).toEqual(["Молоко"]);
    add(a, "молоко", at(15));
    expect(names(15)).toEqual([]);
  });

  test("buying suggestions does not shorten the interval", () => {
    const { a, names } = milk();
    for (const day of [15, 18, 21]) {
      expect(names(day - 1)).toEqual([]);
      buyIt(a, "молоко", at(day));
    }
  });

  test("stop after three refusals until a person turns them on", () => {
    const { a, names } = milk();
    expect(snooze(a, "молоко", NOON + 15 * DAY).stopped).toBe(false);
    expect(names(16)).toEqual([]);
    expect(names(17)).toEqual(["Молоко"]);
    expect(snooze(a, "молоко", NOON + 17 * DAY).stopped).toBe(false);
    const { stopped, undo } = snooze(a, "молоко", NOON + 19 * DAY);
    expect(stopped).toBe(true);
    expect(names(40)).toEqual([]);
    undo();
    expect(names(40)).toEqual(["Молоко"]);
    allowSuggestions(a, "молоко", false);
    expect(names(40)).toEqual([]);
  });

  test("brands count together only when any of them will do", () => {
    const { a, names } = milk(["Простоквашино", "Домик", "Простоквашино", "Домик"]);
    expect(names(15)).toEqual([]);
    setAnyKind(a, a.shelf()[0]?.product ?? "", true);
    expect(names(15)).toEqual(["Молоко"]);
    add(a, "молоко Простоквашино", at(15));
    expect(names(15)).toEqual([]);
  });
});

describe("departments", () => {
  const ids = (list: FamilyList) => list.departments().map(({ id }) => id);

  test("move, also many times into one place", () => {
    const { a } = family();
    moveDepartment(a, "bread", -1);
    expect(ids(a).slice(0, 3)).toEqual(["bread", "veg", "milk"]);
    moveDepartment(a, "bread", -1);
    expect(ids(a)[0]).toBe("bread");
    for (let i = 0; i < 200; i++) moveDepartment(a, "milk", i % 2 ? 1 : -1);
    expect(ids(a).slice(0, 4)).toEqual(["bread", "veg", "milk", "meat"]);
    expect(new Set(ids(a)).size).toBe(13);
  });

  test("a new one stands before the last, products of a removed one move there", () => {
    const { a } = family();
    const id = saveDepartment(a, { name: "Аптека", tint: "#E4F5E1", icon: "pill" });
    expect(ids(a).slice(-2)).toEqual([id, "other"]);
    add(a, "бинт");
    setDepartment(a, "бинт", id);
    const undo = removeDepartment(a, id);
    expect(a.departmentOf("бинт").id).toBe("other");
    undo();
    expect(a.departmentOf("бинт").name).toBe("Аптека");
    removeDepartment(a, "other");
    expect(ids(a)).toContain("other");
  });
});

test("broken values from another phone are left out", () => {
  const { a } = family();
  const { shared } = a;
  add(a, "соль");
  const line = { product: "соль", qty: 1, unit: "pc", by: "x", at: NOON };
  for (const [i, value] of [
    null,
    "текст",
    [],
    { ...line, qty: Number.NaN },
    { ...line, qty: 0 },
    { ...line, unit: "constructor" },
    { ...line, at: "вчера" },
    { ...line, product: "x".repeat(10_000) },
  ].entries()) {
    shared.lines.set(`bad${i}`, value);
    shared.purchases.set(`bad${i}`, value);
    shared.products.set(`bad${i}`, value);
    shared.departments.set(`bad${i}`, value);
    shared.people.set(`bad${i}`, value);
  }
  shared.looks.set("соль", { icon: '"><script>' });
  shared.departments.set("veg", { name: "Овощи", tint: "red;}", icon: "bread" });
  expect(cart(a)).toEqual(["Соль 1 pack"]);
  expect(a.shelf()).toEqual([]);
  expect(a.look("соль")).toEqual({ icon: "salt" });
  expect(a.departments()).toHaveLength(13);
  expect(a.departments()[0]?.tint).toBe("#E4F5E1");
  setPerson(a, "anya", "Аня");
  expect(a.person("anya")).toBe("Аня");
});

test("five years of purchases stay fast", () => {
  const { a } = family();
  const products = Array.from({ length: 300 }, (_, i) => `Товар ${i} вида`);
  a.doc.transact(() => {
    for (const name of products) a.shared.products.set(name, { name, kind: "" });
    for (let i = 0; i < 13_000; i++) {
      const product = products[i % products.length] ?? "";
      const when = NOON + (i / 50) * 7 * DAY;
      a.shared.purchases.set(`p${i}`, {
        ...{ product, qty: 1, unit: "pc", by: "anya", at: when },
        ...{ addedAt: when - DAY, addedBy: "anya" },
      });
    }
  });
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(a.doc));
  const now = NOON + 5 * 365 * DAY;
  const took = (run: () => void) => {
    const start = performance.now();
    run();
    return Math.round(performance.now() - start);
  };
  let list = a;
  const show = () => {
    list.byDepartment(list.cart());
    list.byDepartment(list.shelf());
    list.suggestions(now);
  };
  const open = took(() => {
    list = new FamilyList(doc);
    show();
  });
  const edit = took(() => {
    add(list, "соль", { member: "anya", now });
    show();
  });
  expect(open).toBeLessThan(500);
  expect(edit).toBeLessThan(50);
});
