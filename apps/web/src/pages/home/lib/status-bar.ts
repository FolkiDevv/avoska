import { useEffect } from "react";
import type { OpenSheet } from "../model/screens";

const PAGE = [255, 255, 255];
/** The veils of sheets, see sheet.css. */
const VEIL = [29, 33, 41];
const FIRST_VEIL = 0.42;
const NEXT_VEIL = 0.2;

/** Paints the status bar of the phone like the page under it, so a sheet darkens both. */
export function useStatusBar(sheets: readonly OpenSheet[]) {
  const open = sheets.filter(({ closing }) => !closing);
  const isPhoto = open.at(-1)?.view.type === "photo";
  const color = isPhoto ? "#000" : `rgb(${PAGE.map((_, i) => shade(open.length, i)).join(" ")})`;
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [color]);
}

function shade(veils: number, channel: number): number {
  let value = PAGE[channel] ?? 0;
  for (let i = 0; i < veils; i++) {
    const veil = i === 0 ? FIRST_VEIL : NEXT_VEIL;
    value = value * (1 - veil) + (VEIL[channel] ?? 0) * veil;
  }
  return Math.round(value);
}
