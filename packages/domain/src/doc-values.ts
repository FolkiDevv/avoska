import type * as Y from "yjs";
import type { Department } from "./departments";
import { isPhotoId } from "./photos";
import { MAX_KIND, MAX_NAME, type ProductName } from "./product-name";
import { isQty, isUnit, type Quantity } from "./quantity";

/**
 * What a family shares, as it lies in the Yjs document.
 *
 * Every field that two phones may change at once lives in a map of its own under the product id, so
 * a new photo never overwrites a new department. Values are plain JSON and are replaced as a whole.
 * Any device of the family can write anything here, so every value passes a check on the way out.
 */

/** Grows when an old app could damage the data. The server then asks the old app to update. */
export const SCHEMA_VERSION = 1;

/** A line that somebody put into the cart. Two people may add one product, each with a line. */
export type CartLine = Quantity & { product: string; by: string; at: number };

/** `addedAt` and `addedBy` are needed for the forecast and cannot be restored later. */
export type Purchase = CartLine & {
  /** When the product got into the cart. */
  addedAt: number;
  /** Who put it there: a member, or null when the app suggested it. */
  addedBy: string | null;
};

/** "Ещё есть": the app suggested the product too early. */
export type Snooze = { product: string; at: number };

/** What a person chose instead of the guessed icon. */
export type Look = { icon: string } | { photo: string };

export type DepartmentEdit = Omit<Department, "id"> | { removed: true };

export const MAX_PERSON = 24;
export const MAX_DEPARTMENT = 32;
const MAX_ID = 200;

export function sharedMaps(doc: Y.Doc) {
  return {
    products: doc.getMap("products"),
    lines: doc.getMap("lines"),
    purchases: doc.getMap("purchases"),
    snoozes: doc.getMap("snoozes"),
    /** False when the app must not suggest the product. */
    suggest: doc.getMap("suggest"),
    /** True when any brand of the product will do. */
    anyKind: doc.getMap("anyKind"),
    departmentOf: doc.getMap("departmentOf"),
    looks: doc.getMap("looks"),
    departments: doc.getMap("departments"),
    departmentOrder: doc.getMap("departmentOrder"),
    people: doc.getMap("people"),
  };
}

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields | undefined {
  return typeof value === "object" && value !== null ? (value as Fields) : undefined;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

export function isId(value: unknown): value is string {
  return isText(value, MAX_ID);
}

function isTime(value: unknown): value is number {
  return typeof value === "number" && value > 0 && value < 8.64e15;
}

export function readFlag(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

export function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readId(value: unknown): string | undefined {
  return isId(value) ? value : undefined;
}

export function readPerson(value: unknown): string | undefined {
  return isText(value, MAX_PERSON) ? value : undefined;
}

export function readProduct(value: unknown): ProductName | undefined {
  const { name, kind } = fields(value) ?? {};
  if (!isText(name, MAX_NAME)) return undefined;
  return { name, kind: isText(kind, MAX_KIND) ? kind : "" };
}

export function readLine(value: unknown): CartLine | undefined {
  const { product, qty, unit, by, at } = fields(value) ?? {};
  if (!isId(product) || !isQty(qty) || !isUnit(unit) || !isId(by) || !isTime(at)) return undefined;
  return { product, qty, unit, by, at };
}

export function readPurchase(value: unknown): Purchase | undefined {
  const line = readLine(value);
  const { addedAt, addedBy } = fields(value) ?? {};
  if (!line || !isTime(addedAt) || !(addedBy === null || isId(addedBy))) return undefined;
  return { ...line, addedAt, addedBy };
}

export function readSnooze(value: unknown): Snooze | undefined {
  const { product, at } = fields(value) ?? {};
  return isId(product) && isTime(at) ? { product, at } : undefined;
}

/** Icons become a class name and photos a part of an address, so only the exact form passes. */
export function readLook(value: unknown): Look | undefined {
  const { icon, photo } = fields(value) ?? {};
  if (typeof photo === "string" && isPhotoId(photo)) return { photo };
  if (isIcon(icon)) return { icon };
  return undefined;
}

function isIcon(value: unknown): value is string {
  return typeof value === "string" && /^[a-z_]{1,40}$/.test(value);
}

export function readDepartment(value: unknown): DepartmentEdit | undefined {
  const { name, tint, icon, removed } = fields(value) ?? {};
  if (removed === true) return { removed };
  if (!isText(name, MAX_DEPARTMENT) || !isIcon(icon)) return undefined;
  if (typeof tint !== "string" || !/^#[0-9A-F]{6}$/i.test(tint)) return undefined;
  return { name, tint, icon };
}
