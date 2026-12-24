import { Emoji, emojiNames } from "@/shared/ui/emoji";
import "./icon-grid.css";

type Props = {
  /** Icons that fit best and stand at the beginning. */
  first?: readonly string[];
  chosen: string | undefined;
  onChoose: (icon: string) => void;
};

export function IconGrid({ first = [], chosen, onChoose }: Props) {
  const icons = [...new Set([...first, ...emojiNames])];
  return (
    <div className="icon-grid">
      {icons.map((icon, index) => (
        <button
          key={icon}
          type="button"
          aria-label={`Значок ${index + 1}`}
          aria-pressed={icon === chosen}
          onClick={() => onChoose(icon)}
        >
          <Emoji name={icon} lazy />
        </button>
      ))}
    </div>
  );
}
