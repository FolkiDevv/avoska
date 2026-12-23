import {
  type CartItem,
  convert,
  decrease,
  increase,
  type Quantity,
  setQuantity,
  UNITS,
} from "@avoska/domain";
import { LineIcon } from "@/shared/ui/line-icon";
import { buzz } from "../../lib/buzz";
import { amount, UNIT_NAMES } from "../../lib/words";
import { useList } from "../../model/home-context";
import "./quantity-editor.css";

/** Millilitres are rare, so they show up only when somebody has typed them. */
const COMMON_UNITS = UNITS.filter((unit) => unit !== "ml");

export function QuantityEditor({ item }: { item: CartItem }) {
  const list = useList();
  const units = item.unit === "ml" ? UNITS : COMMON_UNITS;
  const change = (quantity: Quantity) => {
    buzz();
    setQuantity(list, item.product, quantity);
  };
  return (
    <div className="quantity">
      <div className="quantity-step">
        <button type="button" aria-label="Меньше" onClick={() => change(decrease(item))}>
          <LineIcon name="minus" />
        </button>
        <output>{amount(item)}</output>
        <button type="button" aria-label="Больше" onClick={() => change(increase(item))}>
          <LineIcon name="plus" />
        </button>
      </div>
      <fieldset className="quantity-units" aria-label="Единица">
        {units.map((unit) => (
          <button
            key={unit}
            type="button"
            aria-pressed={unit === item.unit}
            onClick={() => change(convert(item, unit))}
          >
            {UNIT_NAMES[unit]}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
