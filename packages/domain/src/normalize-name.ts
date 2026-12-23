/** Makes one product of the same name typed on two devices: "Мёд " and "мед" are equal. */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
}
