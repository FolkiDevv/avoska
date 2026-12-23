import type { ReactNode } from "react";
import { buzz } from "../../lib/buzz";
import "./switch.css";

type Props = {
  on: boolean;
  onChange: (on: boolean) => void;
  note?: string;
  children: ReactNode;
};

export function Switch({ on, onChange, note, children }: Props) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      onClick={() => {
        buzz();
        onChange(!on);
      }}
    >
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
      <i />
    </button>
  );
}
