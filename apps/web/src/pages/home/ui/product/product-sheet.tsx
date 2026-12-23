import {
  allowSuggestions,
  type CartItem,
  daysBetween,
  type FamilyList,
  forgetPurchase,
  removeFromCart,
  setAnyKind,
} from "@avoska/domain";
import { useEffect } from "react";
import { LineIcon } from "@/shared/ui/line-icon";
import { ago, amount, dateOf, days, personName, plural, titleOf } from "../../lib/words";
import { useList, useScreens, useToday } from "../../model/home-context";
import { Avatar, avatarOf } from "../avatar/avatar";
import { QuantityEditor } from "../quantity/quantity-editor";
import { Sheet, useSheet } from "../sheet/sheet";
import { Switch } from "../switch/switch";
import { ProductPicture } from "./product-picture";
import "./product-sheet.css";

const SHOWN_PURCHASES = 8;

export function ProductSheet({ product: opened }: { product: string }) {
  const list = useList();
  const screens = useScreens();
  const { close } = useSheet();
  const product = list.canonical(opened);
  const { name, kind } = list.name(product);
  const item = list.inCart(product);
  const history = list.history(product);
  const kinds = list.kinds(product);
  const isGone = !item && history.length === 0;

  // Another phone may remove the last trace of the product while the sheet is open.
  useEffect(() => {
    if (isGone) close();
  }, [isGone, close]);

  return (
    <Sheet
      label={titleOf(list, product)}
      header={
        <div className="product-head">
          <ProductPicture product={product} />
          <div>
            <h2>{name}</h2>
            {kind && <span className="kind">{kind}</span>}
            <button
              type="button"
              className="link"
              onClick={() => screens.open({ type: "department-of", product })}
            >
              {list.departmentOf(product).name}
            </button>
          </div>
        </div>
      }
    >
      <div className="product-actions">
        <button type="button" onClick={() => screens.open({ type: "name", product })}>
          Изменить название
        </button>
        <button type="button" onClick={() => screens.open({ type: "add", text: `${name} ` })}>
          Добавить другой вид
        </button>
      </div>
      {item && <InCart item={item} />}
      {history.length > 0 && <Habit product={product} />}
      {kinds.length > 1 && (
        <Switch
          on={list.anyKindWillDo(product)}
          onChange={(on) => setAnyKind(list, product, on)}
          note={`${kinds.length} ${plural(kinds.length, "вид", "вида", "видов")} в списке. Если купили один, остальные не подкладываем.`}
        >
          Подойдёт любой вид
        </Switch>
      )}
      {history.length > 0 && <Purchases product={product} />}
      {item && (
        <button
          type="button"
          className="link danger"
          onClick={() => {
            const undo = removeFromCart(list, product);
            close();
            screens.notify(`${titleOf(list, product)}: убрано из Корзины`, undo);
          }}
        >
          Убрать из Корзины
        </button>
      )}
    </Sheet>
  );
}

function InCart({ item }: { item: CartItem }) {
  const list = useList();
  const today = useToday();
  return (
    <>
      <QuantityEditor item={item} />
      <p className="dim">
        Кто добавил: {personName(list, item.by)}, {ago(item.at, today)}
      </p>
    </>
  );
}

/** How long the product lasts, and if the app may put it into the cart itself. */
function Habit({ product }: { product: string }) {
  const list = useList();
  const today = useToday();
  const isReady = list.forecast(product, today).state === "ready";
  return (
    <>
      <p className="product-habit">
        {list.anyKindWillDo(product) && "Считаем все виды вместе. "}
        {habitText(list, product, today)}
      </p>
      {isReady && (
        <Switch
          on={list.mayGetSuggested(product)}
          onChange={(on) => allowSuggestions(list, product, on)}
        >
          Подкладывать в Корзину
        </Switch>
      )}
    </>
  );
}

function habitText(list: FamilyList, product: string, today: number): string {
  const next = list.forecast(product, today);
  if (next.state === "few") {
    const times = plural(next.count, "раз", "раза", "раз");
    return `Куплено ${next.count} ${times}. Прогноз появится после четырёх покупок.`;
  }
  if (next.state === "irregular") {
    return "Покупаете с разными перерывами, поэтому прогноза пока нет.";
  }
  const last = list
    .kinds(product)
    .filter((id) => id === product || list.anyKindWillDo(product))
    .flatMap((id) => list.lastPurchase(id) ?? [])
    .reduce((a, b) => (b.at > a.at ? b : a));
  const left = daysBetween(today, next.runsOutAt);
  const end =
    left > 0
      ? `Закончится примерно ${left === 1 ? "завтра" : `через ${days(left)}`}.`
      : "Скорее всего, уже закончилось.";
  return `${amount(last)} обычно хватает на ${days(next.lasts)}. ${end}`;
}

function Purchases({ product }: { product: string }) {
  const list = useList();
  const screens = useScreens();
  const shown = list.history(product).slice(-SHOWN_PURCHASES).reverse();
  return (
    <>
      <h3>Покупки</h3>
      <ul>
        {shown.map((purchase) => (
          <li key={purchase.id} className="purchase">
            <span>{dateOf(purchase.at)}</span>
            <span>{amount(purchase)}</span>
            <Avatar {...avatarOf(list, purchase.by)} size="small" />
            <button
              type="button"
              aria-label={`Удалить покупку ${dateOf(purchase.at)}`}
              onClick={() => screens.notify("Покупка удалена", forgetPurchase(list, purchase.id))}
            >
              <LineIcon name="close" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
