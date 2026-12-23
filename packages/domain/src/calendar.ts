export const DAY = 86_400_000;

/** Midnight of the same day in the time zone of the device. */
export function startOfDay(time: number): number {
  return new Date(time).setHours(0, 0, 0, 0);
}

/** Calendar days from one moment to another: yesterday evening is one day ago. */
export function daysBetween(from: number, to: number): number {
  // Rounding hides the hour that daylight saving time adds or takes.
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY);
}
