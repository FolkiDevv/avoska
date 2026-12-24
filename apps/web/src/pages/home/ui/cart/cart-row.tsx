import { type RefObject, useEffect, useState } from "react";
import { LineIcon } from "@/shared/ui/line-icon";
import { Avatar } from "../avatar/avatar";
import { Picture, type PictureProps } from "../picture/picture";

/** The tick is seen for a moment, then the row folds. The same numbers are in cart.css. */
const LEAVING_TIME = 380;

type Props = PictureProps & {
  id: string;
  product: string;
  name: string;
  kind: string;
  amount: string;
  by: string | undefined;
  byColor: string | undefined;
  leaving: "bought" | "gone" | undefined;
  /** True when a new row has to draw attention. */
  appears: RefObject<boolean>;
  onOpen: () => void;
  onView: () => void;
  onBuy: () => void;
  onSnooze: (() => void) | undefined;
  onLeft: (id: string) => void;
};

export function CartRow(props: Props) {
  const { id, name, kind, amount, by, byColor, leaving, appears, onLeft, photo, icon } = props;
  const [isNew] = useState(() => appears.current);
  const picture = <Picture photo={photo} icon={icon} letter={props.letter} tint={props.tint} />;
  const title = kind ? `${name} ${kind}` : name;

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => onLeft(id), LEAVING_TIME);
    return () => clearTimeout(timer);
  }, [leaving, id, onLeft]);

  return (
    <li
      className="cart-row"
      data-product={props.product}
      data-new={isNew || undefined}
      data-leaving={leaving}
    >
      <div className="cart-row-fold">
        {photo && (
          <button
            type="button"
            className="cart-row-photo"
            aria-label={`Открыть фото: ${title}`}
            onClick={props.onView}
          >
            {picture}
          </button>
        )}
        <button type="button" className="cart-row-open" onClick={props.onOpen}>
          {!photo && picture}
          <span className="cart-row-text">
            <span className="name">{name}</span>
            {kind && <span className="kind">{kind}</span>}
            <span className="about">
              {amount}
              {by && byColor && <Avatar name={by} color={byColor} size="small" />}
            </span>
          </span>
        </button>
        {props.onSnooze && (
          <button
            type="button"
            className="cart-row-still"
            aria-label={`Ещё есть: ${title}`}
            disabled={leaving !== undefined}
            onClick={props.onSnooze}
          >
            Ещё есть
          </button>
        )}
        <button
          type="button"
          className="cart-row-tick"
          aria-label={`Куплено: ${title}`}
          disabled={leaving !== undefined}
          onClick={props.onBuy}
        >
          <span>
            <LineIcon name="check" />
          </span>
        </button>
      </div>
    </li>
  );
}
