import { isQty, type Unit } from "./quantity";

export type Entry = { name: string; qty?: number; unit?: Unit };

const UNIT_WORDS: Record<string, Unit> = {
  кг: "kg",
  г: "g",
  гр: "g",
  л: "l",
  мл: "ml",
  шт: "pc",
  уп: "pack",
};
const UNIT = Object.keys(UNIT_WORDS).join("|");
const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const AT_END = new RegExp(String.raw`^(.*?\S)[\s,]+(${NUMBER})\s*(${UNIT})?\.?$`, "i");
/** In front, a bare number may be a part of the name ("7 Days"), so the unit is required. */
const AT_START = new RegExp(String.raw`^(${NUMBER})\s*(${UNIT})\.?\s+(\S.*)$`, "i");
/** "Кофе 3 в 1" ends with a number that is not a quantity. */
const PART_OF_NAME = /\d\s+в$/i;

/** Longer text is pasted by mistake. The patterns above also need short input to stay fast. */
const MAX_ENTRY = 120;

/** Splits what a person typed: "молоко 2 л" is a name, a quantity and a unit. */
export function parseEntry(text: string): Entry {
  const typed = text.trim().slice(0, MAX_ENTRY).trimEnd().replace(/\s+/g, " ");
  const end = AT_END.exec(typed);
  if (end?.[1] && end[2] && !PART_OF_NAME.test(end[1])) {
    return entry(end[1], end[2], end[3]) ?? { name: typed };
  }
  const start = AT_START.exec(typed);
  if (start?.[1] && start[3]) return entry(start[3], start[1], start[2]) ?? { name: typed };
  return { name: typed };
}

function entry(name: string, number: string, word: string | undefined): Entry | undefined {
  const qty = Number(number.replace(",", "."));
  if (!isQty(qty)) return undefined;
  const unit = word ? UNIT_WORDS[word.toLowerCase()] : undefined;
  return unit ? { name, qty, unit } : { name, qty };
}
