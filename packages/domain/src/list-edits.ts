import type * as Y from "yjs";
import { recognize, usualQuantity } from "./catalog";
import { type Department, OTHER_DEPARTMENT } from "./departments";
import type { CartLine, Look, Purchase } from "./doc-values";
import type { CartItem, FamilyList, Suggestion } from "./family-list";
import { parseEntry } from "./parse-entry";
import { fullName, nameKey, type ProductName, splitName } from "./product-name";
import type { Quantity } from "./quantity";

/** Who does it and when. */
export type Author = { member: string; now: number };

/** Takes one edit back. What another person has changed since then stays as it is. */
export type Undo = () => void;

type Write = { map: Y.Map<unknown>; key: string; value: unknown };

/** After this many answers "Ещё есть" in a row the app stops suggesting the product. */
const MAX_REFUSALS = 3;

function write(list: FamilyList, writes: Write[]): Undo {
  const done = writes.map((edit) => ({ ...edit, before: edit.map.get(edit.key) }));
  const put = ({ map, key, value }: Write) => {
    if (value === undefined) map.delete(key);
    else map.set(key, value);
  };
  list.doc.transact(() => writes.forEach(put));
  return () => {
    list.doc.transact(() => {
      for (const { map, key, value, before } of done) {
        if (map.get(key) === value) put({ map, key, value: before });
      }
    });
  };
}

export function newId(): string {
  const part = () => Math.random().toString(36).slice(2, 12);
  return part() + part();
}

// Adding

/** What the app understood from the typed text. */
export type Draft = Quantity & {
  name: ProductName;
  /** The product when the family already knows it. */
  product?: string;
  /** True when the text itself names a quantity. */
  exact: boolean;
};

export function interpret(list: FamilyList, text: string): Draft | undefined {
  const entry = parseEntry(text);
  if (nameKey(entry.name) === "") return undefined;
  const product = list.find(entry.name);
  const name = product ? list.name(product) : splitName(entry.name, list.productNames());
  const base = nameKey(name.name);
  const recognized = recognize(name.name, name.kind);
  // Pickled cucumbers come in jars and fresh ones do not: another department tells them apart.
  const isSibling = (id: string) =>
    nameKey(list.name(id).name) === base &&
    list.recognized(id).department === recognized.department;
  const sibling = product ?? list.products().find(isSibling);
  const usual = usualQuantity(recognized);
  const known = product && (list.inCart(product) ?? list.lastPurchase(product));
  const unit =
    entry.unit ??
    (known || (sibling && (list.inCart(sibling) ?? list.lastPurchase(sibling))) || usual).unit;
  return {
    name,
    qty: entry.qty ?? (known || usual).qty,
    unit,
    exact: entry.qty !== undefined,
    ...(product && { product }),
  };
}

/** Puts a draft into the cart and returns its product. An item already there only gets the new quantity. */
export function addDraft(list: FamilyList, draft: Draft, author: Author): string {
  const { name, qty, unit, exact } = draft;
  const { product, writes } = productFor(list, name);
  if (!list.inCart(product)) {
    write(list, [...writes, newLine(list, product, { qty, unit }, author)]);
  } else if (exact) {
    setQuantity(list, product, { qty, unit });
  }
  return product;
}

/** Puts a product back from the shelf, as much as the last time. */
export function addAgain(list: FamilyList, product: string, author: Author): Undo {
  const id = list.canonical(product);
  const last = list.lastPurchase(id) ?? usualQuantity(list.recognized(id));
  if (list.inCart(id)) return () => {};
  return write(list, [newLine(list, id, { qty: last.qty, unit: last.unit }, author)]);
}

function newLine(
  list: FamilyList,
  product: string,
  { qty, unit }: Quantity,
  { member, now }: Author,
): Write {
  // The clock of a phone may be behind. A new line must still be newer than the last purchase.
  const at = Math.max(now, (list.lastPurchase(product)?.at ?? 0) + 1);
  const line: CartLine = { product, qty, unit, by: member, at };
  return { map: list.shared.lines, key: newId(), value: line };
}

/**
 * The id comes from the name, so two phones that add one new product offline agree on it. It stays
 * the same after a rename, and a product that later takes the free name gets another id.
 */
function productFor(list: FamilyList, name: ProductName): { product: string; writes: Write[] } {
  const known = list.find(fullName(name));
  if (known) return { product: known, writes: [] };
  let product = nameKey(fullName(name));
  while (list.hasProductId(product)) product += "~";
  return { product, writes: [{ map: list.shared.products, key: product, value: name }] };
}

// The cart

export function setQuantity(list: FamilyList, product: string, { qty, unit }: Quantity): Undo {
  const last = list.linesOf(product).findLast(({ open }) => open);
  if (!last) return () => {};
  const value: CartLine = { ...last.line, qty, unit };
  return write(list, [{ map: list.shared.lines, key: last.id, value }]);
}

export function removeFromCart(list: FamilyList, product: string): Undo {
  return write(list, dropLines(list, product));
}

/** Moves an item of the cart, or a suggestion, to the shelf. */
export function buy(list: FamilyList, item: CartItem | Suggestion, author: Author): Undo {
  const lines = list.linesOf(item.product);
  const at = Math.max(author.now, ...lines.map(({ line }) => line.at));
  const added =
    "at" in item ? { addedAt: item.at, addedBy: item.by } : { addedAt: at, addedBy: null };
  const { product, qty, unit } = item;
  const purchase: Purchase = { product, qty, unit, by: author.member, at, ...added };
  return write(list, [
    { map: list.shared.purchases, key: item.id, value: purchase },
    ...dropLines(list, product),
  ]);
}

function dropLines(list: FamilyList, product: string): Write[] {
  return list
    .linesOf(product)
    .map(({ id }) => ({ map: list.shared.lines, key: id, value: undefined }));
}

/** Another brand is another product: the old one keeps its history, the cart gets the new one. */
export function switchKind(list: FamilyList, product: string, kind: string, author: Author) {
  const item = list.inCart(product);
  const next = productFor(list, { name: list.name(product).name, kind: kind.trim() });
  if (!item || next.product === list.canonical(product)) return product;
  const { shared } = list;
  const copied: Write[] = [];
  if (next.writes.length > 0) {
    for (const map of [shared.departmentOf, shared.looks]) {
      const value = map.get(list.canonical(product));
      // A photo shows the old package, an icon and a department fit any brand.
      const photo = map === shared.looks && list.look(product).photo !== undefined;
      if (value !== undefined && !photo) copied.push({ map, key: next.product, value });
    }
  }
  write(list, [
    ...dropLines(list, product),
    ...next.writes,
    ...copied,
    ...(list.inCart(next.product) ? [] : [newLine(list, next.product, item, author)]),
  ]);
  return next.product;
}

// The shelf

/** Removes a purchase from the history, together with old lines that it kept closed. */
export function forgetPurchase(list: FamilyList, id: string): Undo {
  const purchase = list.purchase(id);
  if (!purchase) return () => {};
  const closed = list.linesOf(purchase.product).filter(({ open }) => !open);
  return write(list, [
    { map: list.shared.purchases, key: id, value: undefined },
    ...closed.map((line) => ({ map: list.shared.lines, key: line.id, value: undefined })),
  ]);
}

// Suggestions

/** "Ещё есть": moves the forecast. `stopped` tells that the app will not suggest it any more. */
export function snooze(
  list: FamilyList,
  product: string,
  now: number,
): { undo: Undo; stopped: boolean } {
  const boughtAt = list.lastPurchase(product)?.at ?? 0;
  const refusals = list.snoozes(product).filter((at) => at > boughtAt).length;
  const stopped = (refusals + 1) % MAX_REFUSALS === 0;
  const { shared } = list;
  // Two people who answer one suggestion offline answer it once.
  const key = `${boughtAt.toString(36)}:${refusals}:${product}`;
  const undo = write(list, [
    { map: shared.snoozes, key, value: { product, at: Math.max(now, boughtAt + 1) } },
    ...(stopped ? [{ map: shared.suggest, key: list.suggestKey(product), value: false }] : []),
  ]);
  return { undo, stopped };
}

export function allowSuggestions(list: FamilyList, product: string, allowed: boolean) {
  write(list, [{ map: list.shared.suggest, key: list.suggestKey(product), value: allowed }]);
}

export function setAnyKind(list: FamilyList, product: string, anyKind: boolean) {
  write(list, [{ map: list.shared.anyKind, key: list.baseKey(product), value: anyKind }]);
}

// Products

/** Returns false when another product already has this name. */
export function renameProduct(list: FamilyList, product: string, name: ProductName): boolean {
  const same = list.find(fullName(name));
  if (same !== undefined && same !== list.canonical(product)) return false;
  setEverywhere(list, list.shared.products, product, name);
  return true;
}

export function setDepartment(list: FamilyList, product: string, department: string) {
  setEverywhere(list, list.shared.departmentOf, product, department);
}

/** Without a look the product gets its guessed icon back. */
export function setLook(list: FamilyList, product: string, look: Look | undefined): Undo {
  return setEverywhere(list, list.shared.looks, product, look);
}

function setEverywhere(list: FamilyList, map: Y.Map<unknown>, product: string, value: unknown) {
  return write(
    list,
    list.aliases(product).map((key) => ({ map, key, value })),
  );
}

// Departments

/** Creates a department when there is no id. A new one stands before "Другое". */
export function saveDepartment(
  list: FamilyList,
  { id = newId(), name, tint, icon }: Omit<Department, "id"> & { id?: string },
): string {
  const { shared } = list;
  const all = list.departments();
  const isNew = !all.some((department) => department.id === id);
  write(list, [
    { map: shared.departments, key: id, value: { name, tint, icon } },
    ...(isNew ? placeBefore(list, id, OTHER_DEPARTMENT) : []),
  ]);
  return id;
}

export function removeDepartment(list: FamilyList, id: string): Undo {
  return write(list, [{ map: list.shared.departments, key: id, value: { removed: true } }]);
}

export function moveDepartment(list: FamilyList, id: string, step: -1 | 1) {
  const ids = list.departments().map((department) => department.id);
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return;
  write(list, placeBefore(list, id, ids[step > 0 ? to + 1 : to]));
}

/** Changes one number, so two people may move different departments at once. */
function placeBefore(list: FamilyList, id: string, next: string | undefined): Write[] {
  const map = list.shared.departmentOrder;
  const ids = list
    .departments()
    .map((department) => department.id)
    .filter((other) => other !== id);
  const index = next === undefined ? ids.length : ids.indexOf(next);
  const before = ids[index - 1];
  const after = ids[index];
  const low = before === undefined ? undefined : list.departmentOrder(before);
  const high = after === undefined ? undefined : list.departmentOrder(after);
  let order = 0;
  if (low !== undefined && high !== undefined) order = (low + high) / 2;
  else if (low !== undefined) order = low + 1;
  else if (high !== undefined) order = high - 1;
  if (order !== low && order !== high) return [{ map, key: id, value: order }];
  // There is no number left between the neighbours, so everybody gets a new one.
  return ids.toSpliced(index, 0, id).map((key, value) => ({ map, key, value }));
}

// People

export function setPerson(list: FamilyList, member: string, name: string) {
  write(list, [{ map: list.shared.people, key: member, value: name }]);
}
