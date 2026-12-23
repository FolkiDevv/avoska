import { normalizeName } from "./normalize-name";

/** «Кофе» with the kind «Jacobs, тёмная обжарка». The kind is empty when it does not matter. */
export type ProductName = { name: string; kind: string };

export const MAX_NAME = 40;
export const MAX_KIND = 60;

/** Products people often buy by brand. The words after them are the brand or the kind. */
const COMMON = [
  "кофе|чай|какао|молоко|кефир|йогурт|творог|сметана|сливки|сыр|яйца|хлеб|батон|лаваш|сок|вода",
  "квас|лимонад|пиво|вино|шоколад|печенье|конфеты|чипсы|мороженое|пельмени|пицца|колбаса|сосиски",
  "ветчина|макароны|спагетти|рис|гречка|мука|сахар|соль|мёд|кетчуп|майонез|шампунь|мыло",
  "зубная паста|стиральный порошок|туалетная бумага|подгузники|корм|яблоки|помидоры|огурцы",
  "картофель|картошка",
]
  .join("|")
  .split("|")
  .map(normalizeName);

export function fullName({ name, kind }: ProductName): string {
  return kind ? `${name} ${kind}` : name;
}

/** Two names with the same key are the same product, whatever case and punctuation they use. */
export function nameKey(name: string): string {
  return normalizeName(name.replace(/[,«»"]/g, " "));
}

/** Separates the product from its brand or kind. `known` are names the family already uses. */
export function splitName(text: string, known: Iterable<string> = []): ProductName {
  // A comma may come without a space, but "3,2%" stays whole.
  const spaced = text.trim().replace(/,(?=[^\s\d])/g, ", ");
  const words = spaced.split(/\s+/);
  const typed = normalizeName(spaced);
  let base = "";
  for (const name of [...COMMON, ...Array.from(known, normalizeName)]) {
    const starts = typed === name || typed.startsWith(`${name} `) || typed.startsWith(`${name},`);
    if (starts && name.length > base.length) base = name;
  }
  const length = base ? base.split(" ").length : brandAt(words);
  return {
    name: capitalize(words.slice(0, length).join(" ").replace(/,$/, "")).slice(0, MAX_NAME),
    kind: words.slice(length).join(" ").slice(0, MAX_KIND),
  };
}

/** A capital letter, a Latin letter or a quote after the first word begins a brand. */
function brandAt(words: string[]): number {
  const index = words.findIndex((word, i) => i > 0 && /^[«"A-Za-zА-ЯЁ]/.test(word));
  return index > 0 ? index : words.length;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
