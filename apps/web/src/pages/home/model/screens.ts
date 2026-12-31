import { useSyncExternalStore } from "react";

/** What a sheet over the list shows. */
export type View =
  | { type: "add"; text?: string }
  | { type: "product"; product: string }
  | { type: "name"; product: string }
  | { type: "look"; product: string }
  | { type: "photo"; product: string }
  | { type: "department-of"; product: string }
  | { type: "departments" }
  /** Without an id it is a new department, and the product that needed it moves there. */
  | { type: "department"; id?: string; product?: string }
  | { type: "family" }
  /** With `own` the code is for one more device of the head. */
  | { type: "invite"; own?: boolean }
  | { type: "exclude"; member: string }
  | { type: "disconnect"; device: string }
  | { type: "head" }
  | { type: "leave" }
  | { type: "sync" };

export type OpenSheet = { id: number; view: View; closing: boolean };
export type Toast = { id: number; text: string; undo?: () => void };

type State = { sheets: readonly OpenSheet[]; toast: Toast | undefined };

const TOAST_TIME = 6000;

/** The sheets that lie over the list, one on another, and the short message about the last action. */
export class Screens {
  state: State = { sheets: [], toast: undefined };
  readonly #listeners = new Set<() => void>();
  #lastId = 0;
  #timer = 0;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  open(view: View) {
    this.dismiss();
    this.#set({ sheets: [...this.state.sheets, { id: this.#nextId(), view, closing: false }] });
  }

  /** Starts to close a sheet. It leaves the list when its animation ends. */
  close(id: number) {
    if (!this.state.sheets.some((sheet) => sheet.id === id && !sheet.closing)) return;
    this.#set({
      sheets: this.state.sheets.map((sheet) =>
        sheet.id === id ? { ...sheet, closing: true } : sheet,
      ),
    });
  }

  closeAll() {
    this.#set({ sheets: this.state.sheets.map((sheet) => ({ ...sheet, closing: true })) });
  }

  remove(id: number) {
    this.#set({ sheets: this.state.sheets.filter((sheet) => sheet.id !== id) });
  }

  notify(text: string, undo?: () => void) {
    clearTimeout(this.#timer);
    this.#set({ toast: { id: this.#nextId(), text, ...(undo && { undo }) } });
    this.#timer = window.setTimeout(() => this.dismiss(), TOAST_TIME);
  }

  dismiss() {
    clearTimeout(this.#timer);
    this.#set({ toast: undefined });
  }

  #nextId(): number {
    this.#lastId += 1;
    return this.#lastId;
  }

  #set(change: Partial<State>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }
}

export function useScreensState(screens: Screens): State {
  return useSyncExternalStore(screens.subscribe, () => screens.state);
}
