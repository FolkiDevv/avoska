import { daysBetween, type FamilyList, fullName, type Quantity, type Unit } from "@avoska/domain";

export function plural(count: number, one: string, few: string, many: string): string {
  const tens = count % 100;
  const units = count % 10;
  if (tens > 10 && tens < 20) return many;
  if (units === 1) return one;
  return units > 1 && units < 5 ? few : many;
}

export function days(count: number): string {
  return `${count} ${plural(count, "день", "дня", "дней")}`;
}

export function ago(time: number, now: number): string {
  const count = daysBetween(time, now);
  if (count <= 0) return "сегодня";
  return count === 1 ? "вчера" : `${days(count)} назад`;
}

const dayAndMonth = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });

export function dateOf(time: number): string {
  return dayAndMonth.format(time);
}

/** Only a phone without a network needs these, so the start of the app does not prepare them. */
function clock(time: number): string {
  return new Date(time).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

/** «14:05», or «30.12» when it was not today. */
export function shortMoment(time: number, now: number): string {
  if (daysBetween(time, now) <= 0) return clock(time);
  return new Date(time).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
}

/** «вчера в 14:05», «30 декабря в 14:05». */
export function momentOf(time: number, now: number): string {
  const day = daysBetween(time, now) > 1 ? dateOf(time) : ago(time, now);
  return `${day} в ${clock(time)}`;
}

export const UNIT_NAMES: Record<Unit, string> = {
  pc: "шт",
  pack: "уп",
  kg: "кг",
  g: "г",
  l: "л",
  ml: "мл",
};

const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3, useGrouping: false });

export function amount({ qty, unit }: Quantity): string {
  return `${number.format(qty)} ${UNIT_NAMES[unit]}`;
}

/** The whole name in one line: «Кофе Jacobs, тёмная обжарка». */
export function titleOf(list: FamilyList, product: string): string {
  return fullName(list.name(product));
}

export function personName(list: FamilyList, member: string): string {
  return list.person(member) ?? "Участник";
}
