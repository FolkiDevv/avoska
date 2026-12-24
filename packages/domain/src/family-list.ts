import type * as Y from "yjs";
import { startOfDay } from "./calendar";
import { type Recognized, recognize } from "./catalog";
import { DEFAULT_DEPARTMENTS, type Department, OTHER_DEPARTMENT } from "./departments";
import {
  type CartLine,
  type DepartmentEdit,
  type Look,
  type Purchase,
  readDepartment,
  readFlag,
  readId,
  readLine,
  readLook,
  readNumber,
  readPerson,
  readProduct,
  readPurchase,
  readSnooze,
  type Snooze,
  sharedMaps,
} from "./doc-values";
import { type Forecast, forecast } from "./forecast";
import { Mirror } from "./mirror";
import { normalizeName } from "./normalize-name";
import { fullName, nameKey, type ProductName } from "./product-name";
import type { Quantity } from "./quantity";

export type CartItem = Quantity & {
  /** The id of the future purchase: whoever ticks this item, on any phone, makes the same one. */
  id: string;
  product: string;
  by: string;
  at: number;
};

export type ShelfItem = Purchase & { id: string };

/** A product the app thinks has run out, with the quantity bought the last time. */
export type Suggestion = Quantity & { id: string; product: string };

/** The forecast looks at a few intervals only, so years of history cost nothing. */
const FORECAST_PURCHASES = 40;

/** Everything the screens show, worked out from the shared document of a family. */
export class FamilyList {
  readonly doc: Y.Doc;
  readonly shared: ReturnType<typeof sharedMaps>;
  /** Grows with every change, so the interface knows when to read the list again. */
  revision = 0;

  readonly #products: Mirror<ProductName>;
  readonly #lines: Mirror<CartLine>;
  readonly #purchases: Mirror<Purchase>;
  readonly #snoozes: Mirror<Snooze>;
  readonly #suggest: Mirror<boolean>;
  readonly #anyKind: Mirror<boolean>;
  readonly #departmentOf: Mirror<string>;
  readonly #looks: Mirror<Look>;
  readonly #departments: Mirror<DepartmentEdit>;
  readonly #departmentOrder: Mirror<number>;
  readonly #people: Mirror<string>;

  /** Product ids by name. Two phones may give one name to two products: the first id then wins. */
  readonly #sameName = new Map<string, string[]>();
  /** The full name and the name without the brand, ready for comparison. */
  readonly #keys = new Map<string, { full: string; base: string }>();
  /** Purchases by the product id they were written with. */
  readonly #bought = new Map<string, Map<string, Purchase>>();
  readonly #histories = new Map<string, ShelfItem[]>();
  readonly #forecasts = new Map<string, { day: number; value: Forecast }>();
  readonly #views = new Map<string, unknown>();
  readonly #listeners = new Set<() => void>();

  constructor(doc: Y.Doc) {
    this.doc = doc;
    this.shared = sharedMaps(doc);
    const { shared } = this;
    this.#products = new Mirror(shared.products, readProduct, (id, _, name) => {
      this.#reindexName(id, name);
    });
    this.#lines = new Mirror(shared.lines, readLine);
    this.#purchases = new Mirror(shared.purchases, readPurchase, (id, before, after) => {
      if (before) this.#boughtOf(before.product).delete(id);
      if (after) this.#boughtOf(after.product).set(id, after);
      for (const purchase of [before, after]) if (purchase) this.#forgetHistory(purchase.product);
    });
    this.#snoozes = new Mirror(shared.snoozes, readSnooze, () => this.#forecasts.clear());
    this.#suggest = new Mirror(shared.suggest, readFlag);
    this.#anyKind = new Mirror(shared.anyKind, readFlag, () => this.#forecasts.clear());
    this.#departmentOf = new Mirror(shared.departmentOf, readId);
    this.#looks = new Mirror(shared.looks, readLook);
    this.#departments = new Mirror(shared.departments, readDepartment);
    this.#departmentOrder = new Mirror(shared.departmentOrder, readNumber);
    this.#people = new Mirror(shared.people, readPerson);
    // Observers above run inside the transaction, so by now every copy is up to date.
    doc.on("afterTransaction", ({ changed }: Y.Transaction) => {
      if (changed.size === 0) return;
      this.#views.clear();
      this.revision += 1;
      for (const listener of this.#listeners) listener();
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  // Products

  name(product: string): ProductName {
    return this.#products.values.get(this.canonical(product)) ?? { name: product, kind: "" };
  }

  /** The id that stands for all products with the same name. */
  canonical(product: string): string {
    return this.aliases(product)[0] ?? product;
  }

  /** All ids that show up as this product. */
  aliases(product: string): string[] {
    const keys = this.#keys.get(product);
    return (keys && this.#sameName.get(keys.full)) ?? [product];
  }

  hasProductId(id: string): boolean {
    return this.shared.products.has(id);
  }

  find(name: string): string | undefined {
    return this.#sameName.get(nameKey(name))?.[0];
  }

  /** Products that somebody has bought or is going to buy. */
  products(): string[] {
    return this.#view("products", () => {
      const ids = new Set(this.cart().map(({ product }) => product));
      for (const { product } of this.shelf()) ids.add(product);
      return [...ids];
    });
  }

  productNames(): string[] {
    return this.products().map((product) => this.name(product).name);
  }

  /** Brands and kinds of one product, itself included. */
  kinds(product: string): string[] {
    const base = this.baseKey(product);
    const kinds = this.products().filter((id) => this.baseKey(id) === base);
    return kinds.length > 0 ? kinds : [this.canonical(product)];
  }

  anyKindWillDo(product: string): boolean {
    return this.#anyKind.values.get(this.baseKey(product)) ?? false;
  }

  /** The key for settings that all brands of a product share. */
  baseKey(product: string): string {
    return this.#keys.get(this.canonical(product))?.base ?? product;
  }

  look(product: string): Partial<{ icon: string; photo: string }> {
    const chosen = this.#firstOf(this.#looks, product);
    if (chosen) return chosen;
    const { icon } = this.recognized(product);
    return icon ? { icon } : {};
  }

  hasOwnLook(product: string): boolean {
    return this.#firstOf(this.#looks, product) !== undefined;
  }

  recognized(product: string): Recognized {
    const { name, kind } = this.name(product);
    return recognize(name, kind);
  }

  /** Photos of every product, to keep them on the phone and to clean up the others. */
  photos(): Set<string> {
    const photos = new Set<string>();
    for (const look of this.#looks.values.values()) if ("photo" in look) photos.add(look.photo);
    return photos;
  }

  // Departments

  departments(): Department[] {
    return this.#view("departments", () => {
      const all = new Map<string, Department & { order: number }>();
      for (const [order, department] of DEFAULT_DEPARTMENTS.entries()) {
        all.set(department.id, { ...department, order });
      }
      for (const [id, edit] of this.#departments.values) {
        if ("removed" in edit) {
          if (id !== OTHER_DEPARTMENT) all.delete(id);
        } else {
          all.set(id, { ...edit, id, order: all.get(id)?.order ?? DEFAULT_DEPARTMENTS.length });
        }
      }
      for (const [id, order] of this.#departmentOrder.values) {
        const department = all.get(id);
        if (department) department.order = order;
      }
      return [...all.values()].sort((a, b) => a.order - b.order || compare(a.id, b.id));
    });
  }

  departmentOrder(id: string): number {
    const index = DEFAULT_DEPARTMENTS.findIndex((department) => department.id === id);
    return this.#departmentOrder.values.get(id) ?? (index < 0 ? DEFAULT_DEPARTMENTS.length : index);
  }

  /** The department a person chose, or the guessed one, or "Другое" when it is gone. */
  departmentOf(product: string): Department {
    const chosen = this.#firstOf(this.#departmentOf, product);
    return this.#department(chosen, this.recognized(product).department);
  }

  /** What a product that nobody has added yet is going to look like. */
  guess({ name, kind }: ProductName): { icon: string | undefined; department: Department } {
    const { icon, department } = recognize(name, kind);
    return { icon, department: this.#department(department) };
  }

  /** Groups items the way the shop is laid out. Brands of one product stay next to each other. */
  byDepartment<T extends { product: string }>(items: readonly T[]) {
    const groups = new Map<string, Map<string, T[]>>();
    for (const item of items) {
      const { id } = this.departmentOf(item.product);
      const bases = groups.get(id) ?? new Map<string, T[]>();
      groups.set(id, bases);
      const base = this.baseKey(item.product);
      bases.set(base, [...(bases.get(base) ?? []), item]);
    }
    return this.departments().flatMap((department) => {
      const bases = groups.get(department.id);
      return bases ? [{ department, items: [...bases.values()].flat() }] : [];
    });
  }

  // Cart

  /** One item per product, the oldest first. */
  cart(): CartItem[] {
    return this.#view("cart", () => {
      const items = new Map<string, CartItem>();
      const lines = [...this.#lines.values].sort(
        ([idA, a], [idB, b]) => a.at - b.at || compare(idA, idB),
      );
      for (const [id, line] of lines) {
        if (this.#isBought(id, line)) continue;
        const product = this.canonical(line.product);
        const item = items.get(product);
        // The need appeared with the first line, and the last one knows the right quantity.
        if (item) Object.assign(item, { qty: line.qty, unit: line.unit });
        else items.set(product, { ...line, id, product });
      }
      return [...items.values()];
    });
  }

  inCart(product: string): CartItem | undefined {
    const id = this.canonical(product);
    return this.cart().find((item) => item.product === id);
  }

  /** Every line of a product, the oldest first. `open` tells if the cart still shows it. */
  linesOf(product: string): { id: string; line: CartLine; open: boolean }[] {
    const ids = new Set(this.aliases(product));
    return [...this.#lines.values]
      .filter(([, line]) => ids.has(line.product))
      .sort(([idA, a], [idB, b]) => a.at - b.at || compare(idA, idB))
      .map(([id, line]) => ({ id, line, open: !this.#isBought(id, line) }));
  }

  /** A purchase closes its own line and every line added before it, seen by the buyer or not. */
  #isBought(id: string, line: CartLine): boolean {
    if (this.#purchases.values.has(id)) return true;
    const last = this.lastPurchase(line.product);
    return last !== undefined && last.at >= line.at;
  }

  // Shelf

  /** Purchases of a product, the oldest first. */
  history(product: string): ShelfItem[] {
    const id = this.canonical(product);
    const known = this.#histories.get(id);
    if (known) return known;
    const history = this.aliases(id)
      .flatMap((alias) => [...(this.#bought.get(alias) ?? [])])
      .map(([key, purchase]) => ({ ...purchase, id: key, product: id }))
      .sort((a, b) => a.at - b.at || compare(a.id, b.id));
    this.#histories.set(id, history);
    return history;
  }

  lastPurchase(product: string): ShelfItem | undefined {
    return this.history(product).at(-1);
  }

  purchase(id: string): Purchase | undefined {
    return this.#purchases.values.get(id);
  }

  /** The last purchase of every product, the newest first. */
  shelf(): ShelfItem[] {
    return this.#view("shelf", () => {
      const products = new Set([...this.#bought.keys()].map((id) => this.canonical(id)));
      return [...products]
        .flatMap((product) => this.lastPurchase(product) ?? [])
        .sort((a, b) => b.at - a.at || compare(a.id, b.id));
    });
  }

  // Forecast

  forecast(product: string, now: number): Forecast {
    const key = this.suggestKey(product);
    const day = startOfDay(now);
    const known = this.#forecasts.get(key);
    if (known?.day === day) return known.value;
    const group = this.#replaceable(product);
    const purchases = group
      .flatMap((id) => this.history(id).slice(-FORECAST_PURCHASES))
      .map((purchase) => ({
        ...purchase,
        neededAt: purchase.addedAt,
        suggested: purchase.addedBy === null,
      }));
    const value = forecast(purchases, this.snoozes(product), now);
    this.#forecasts.set(key, { day, value });
    return value;
  }

  /** The moments of "Ещё есть" for a product and everything that replaces it. */
  snoozes(product: string): number[] {
    // Map.groupBy would do, but phones with Safari 17.3 or Chrome 116 do not have it.
    const all = this.#view("snoozes", () => {
      const byProduct = new Map<string, Snooze[]>();
      for (const snooze of this.#snoozes.values.values()) {
        const id = this.canonical(snooze.product);
        const same = byProduct.get(id);
        if (same) same.push(snooze);
        else byProduct.set(id, [snooze]);
      }
      return byProduct;
    });
    return this.#replaceable(product).flatMap((id) => all.get(id)?.map(({ at }) => at) ?? []);
  }

  mayGetSuggested(product: string): boolean {
    return this.#suggest.values.get(this.suggestKey(product)) ?? true;
  }

  /** The key for the settings of suggestions: one for all brands when any of them will do. */
  suggestKey(product: string): string {
    return this.anyKindWillDo(product) ? `any:${this.baseKey(product)}` : this.canonical(product);
  }

  /** What has probably run out. Of brands that replace each other, the last one bought. */
  suggestions(now: number): Suggestion[] {
    return this.#view(`suggestions:${startOfDay(now)}`, () => {
      const seen = new Set<string>();
      const inCart = new Set(this.cart().map(({ product }) => this.suggestKey(product)));
      return this.shelf().flatMap(({ product, qty, unit, at }) => {
        const key = this.suggestKey(product);
        if (seen.has(key)) return [];
        seen.add(key);
        if (inCart.has(key) || !this.mayGetSuggested(product)) return [];
        const next = this.forecast(product, now);
        if (next.state !== "ready" || !next.due) return [];
        // Two phones that buy one suggestion offline make one purchase.
        return [{ id: `auto:${at.toString(36)}:${product}`, product, qty, unit }];
      });
    });
  }

  // People

  person(member: string): string | undefined {
    return this.#people.values.get(member);
  }

  people(): ReadonlyMap<string, string> {
    return this.#people.values;
  }

  // Insides

  /** The first of these departments that still exists, or "Другое". */
  #department(...ids: (string | undefined)[]): Department {
    const all = this.departments();
    for (const id of [...ids, OTHER_DEPARTMENT]) {
      const found = all.find((department) => department.id === id);
      if (found) return found;
    }
    throw new Error("The department for everything else cannot be removed");
  }

  #replaceable(product: string): string[] {
    return this.anyKindWillDo(product) ? this.kinds(product) : [this.canonical(product)];
  }

  #firstOf<T>(mirror: Mirror<T>, product: string): T | undefined {
    for (const id of this.aliases(product)) {
      const value = mirror.values.get(id);
      if (value !== undefined) return value;
    }
    return undefined;
  }

  #boughtOf(product: string): Map<string, Purchase> {
    const known = this.#bought.get(product);
    if (known) return known;
    const created = new Map<string, Purchase>();
    this.#bought.set(product, created);
    return created;
  }

  /** Drops what was worked out for a product and for everything that shares its name. */
  #forgetHistory(product: string) {
    for (const id of [product, ...this.aliases(product)]) {
      this.#histories.delete(id);
      this.#forecasts.delete(id);
    }
    this.#forecasts.delete(`any:${this.baseKey(product)}`);
  }

  #reindexName(id: string, name: ProductName | undefined) {
    // A name may join two products or part them, so both the old and the new group start over.
    this.#forgetHistory(id);
    const old = this.#keys.get(id)?.full;
    if (old !== undefined) {
      const rest = (this.#sameName.get(old) ?? []).filter((other) => other !== id);
      if (rest.length > 0) this.#sameName.set(old, rest);
      else this.#sameName.delete(old);
    }
    if (name) {
      const full = nameKey(fullName(name));
      this.#keys.set(id, { full, base: normalizeName(name.name) });
      this.#sameName.set(full, [...(this.#sameName.get(full) ?? []), id].sort(compare));
    } else {
      this.#keys.delete(id);
    }
    this.#forgetHistory(id);
  }

  #view<T>(key: string, build: () => T): T {
    if (!this.#views.has(key)) this.#views.set(key, build());
    return this.#views.get(key) as T;
  }
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
