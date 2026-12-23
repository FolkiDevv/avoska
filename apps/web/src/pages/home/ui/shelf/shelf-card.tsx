import { capitalize } from "@avoska/domain";
import { memo } from "react";
import { LineIcon } from "@/shared/ui/line-icon";
import { Avatar } from "../avatar/avatar";
import { PictureContent, type PictureProps, tintStyle } from "../picture/picture";

type Props = PictureProps & {
  product: string;
  name: string;
  kind: string;
  bought: string;
  amount: string;
  by: string;
  byColor: string;
  inCart: boolean;
  runsOut: boolean;
  onOpen: (product: string) => void;
  onView: (product: string) => void;
  onPut: (product: string) => void;
};

export const ShelfCard = memo(function ShelfCard(props: Props) {
  const { product, name, kind, photo, icon, inCart } = props;
  const title = kind ? `${name} ${kind}` : name;
  return (
    <li className="card" style={tintStyle(props.tint)}>
      <button type="button" className="card-open" onClick={() => props.onOpen(product)}>
        <PictureContent photo={photo} icon={icon} letter={props.letter} lazy />
        <span className="card-text">
          <span className="name">{name}</span>
          {kind && <span className="kind">{kind}</span>}
          <span className="card-when">{capitalize(props.bought)}</span>
          <span className="about">
            {props.amount}
            <Avatar name={props.by} color={props.byColor} size="small" />
          </span>
          {props.runsOut && <span className="card-soon">Заканчивается</span>}
        </span>
      </button>
      {photo && (
        <button
          type="button"
          className="card-photo"
          aria-label={`Открыть фото: ${title}`}
          onClick={() => props.onView(product)}
        />
      )}
      <button
        type="button"
        className="card-put"
        aria-label={`${inCart ? "Уже в Корзине" : "В Корзину"}: ${title}`}
        disabled={inCart}
        onClick={() => props.onPut(product)}
      >
        <LineIcon name={inCart ? "check" : "plus"} />
      </button>
    </li>
  );
});
