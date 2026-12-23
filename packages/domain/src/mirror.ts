import type * as Y from "yjs";

/**
 * A plain copy of a shared map that holds only valid values. Reading a Y.Map walks its history,
 * so the interface reads this copy, and a change touches only the keys that have changed.
 */
export class Mirror<T> {
  readonly values = new Map<string, T>();

  constructor(
    shared: Y.Map<unknown>,
    read: (value: unknown) => T | undefined,
    onChange?: (key: string, before: T | undefined, after: T | undefined) => void,
  ) {
    const apply = (key: string, raw: unknown) => {
      const before = this.values.get(key);
      const after = read(raw);
      if (after === undefined) this.values.delete(key);
      else this.values.set(key, after);
      onChange?.(key, before, after);
    };
    for (const [key, raw] of shared.entries()) apply(key, raw);
    shared.observe(({ keysChanged }) => {
      for (const key of keysChanged) apply(key, shared.get(key));
    });
  }
}
