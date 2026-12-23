import type { FamilyList } from "@avoska/domain";
import type { CSSProperties } from "react";
import { personName } from "../../lib/words";
import "./avatar.css";

const COLORS = ["#7a5ae0", "#c2500f", "#1769c2", "#b8326f", "#12824a", "#5b6270"];

export type AvatarProps = { name: string; color: string };

export function avatarOf(list: FamilyList, member: string): AvatarProps {
  // The order of ids is the same on every phone, so a person has one colour everywhere.
  const index = [...list.people().keys()].sort().indexOf(member);
  return {
    name: personName(list, member),
    color: COLORS[Math.max(0, index) % COLORS.length] ?? "",
  };
}

export function Avatar({ name, color, size }: AvatarProps & { size?: "small" | "large" }) {
  return (
    <span
      className="avatar"
      data-size={size}
      style={{ "--color": color } as CSSProperties}
      title={name}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
