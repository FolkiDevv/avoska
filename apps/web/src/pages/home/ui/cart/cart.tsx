import {
  buy,
  type CartItem,
  DAY,
  daysBetween,
  type FamilyList,
  type Suggestion,
  snooze,
} from "@avoska/domain";
import { useCallback, useEffect, useRef, useState } from "react";
import { Emoji } from "@/shared/ui/emoji";
import { buzz } from "../../lib/buzz";
import { amount, days, titleOf } from "../../lib/words";
import { useAuthor, useList, useScreens, useToday } from "../../model/home-context";
import { avatarOf } from "../avatar/avatar";
import { pictureOf, Tile } from "../picture/picture";
import { CartRow } from "./cart-row";
import "./cart.css";

type Item = CartItem | Suggestion;
/** An item that is already gone from the list and still slides out of the screen. */
type Leaving = { item: Item; index: number; bought: boolean };

export function Cart() {
  const list = useList();
  const today = useToday();
  const screens = useScreens();
  const author = useAuthor();
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  // Only what comes later appears with a movement, the first screen is simply there.
  const started = useRef(false);
  useEffect(() => {
    started.current = true;
  }, []);

  const suggestions = withLeaving(
    list.byDepartment(list.suggestions(today)).flatMap(({ items }) => items),
    leaving.filter(({ item }) => !isInCart(item)),
  );
  const items = [...list.cart()];
  for (const { item } of leaving) {
    if (isInCart(item) && !items.some(({ id }) => id === item.id)) items.push(item);
  }
  const groups = list.byDepartment(items.sort((a, b) => a.at - b.at));

  /** The change is saved at once, and the row stays for the time of its animation. */
  const startLeaving = (item: Item, bought: boolean) => {
    const index = suggestions.findIndex(({ id }) => id === item.id);
    setLeaving((all) => [...all, { item, index, bought }]);
  };
  const left = useCallback((id: string) => {
    setLeaving((all) => all.filter(({ item }) => item.id !== id));
  }, []);

  const onBuy = (item: Item) => {
    buzz(12);
    startLeaving(item, true);
    const undo = buy(list, item, author());
    screens.notify(`${titleOf(list, item.product)}: теперь на Полке`, undo);
  };
  const onSnooze = (item: Item) => {
    buzz();
    startLeaving(item, false);
    const { undo, stopped } = snooze(list, item.product, Date.now());
    const what = stopped
      ? "больше не подкладываю. Включить можно на Полке"
      : `напомню через ${days(daysToNext(list, item.product))}`;
    screens.notify(`${titleOf(list, item.product)}: ${what}`, undo);
  };

  const row = (item: Item) => {
    const { name, kind } = list.name(item.product);
    const state = leaving.find((other) => other.item.id === item.id);
    const by = isInCart(item) ? avatarOf(list, item.by) : undefined;
    return (
      <CartRow
        key={item.id}
        id={item.id}
        product={item.product}
        name={name}
        kind={kind}
        amount={amount(item)}
        {...pictureOf(list, item.product)}
        by={by?.name}
        byColor={by?.color}
        leaving={state ? (state.bought ? "bought" : "gone") : undefined}
        appears={started}
        onOpen={() => screens.open({ type: "product", product: item.product })}
        onView={() => screens.open({ type: "photo", product: item.product })}
        onBuy={() => onBuy(item)}
        onSnooze={isInCart(item) ? undefined : () => onSnooze(item)}
        onLeft={left}
      />
    );
  };

  if (groups.length === 0 && suggestions.length === 0) {
    return (
      <div className="blank">
        <Tile tint="#E4F5E1">
          <Emoji name="basket" />
        </Tile>
        <h2>Корзина пуста</h2>
        <p>Нажмите «+» и напишите, что купить, или добавьте товар с Полки.</p>
      </div>
    );
  }
  return (
    <>
      {suggestions.length > 0 && (
        <section className="soon">
          <h2>Похоже, закончилось</h2>
          <ul>{suggestions.map(row)}</ul>
        </section>
      )}
      {groups.map(({ department, items: rows }) => (
        <section key={department.id} className="group">
          <h2>{department.name}</h2>
          <ul>{rows.map(row)}</ul>
        </section>
      ))}
    </>
  );
}

function isInCart(item: Item): item is CartItem {
  return "at" in item;
}

function withLeaving(items: readonly Item[], leaving: Leaving[]): Item[] {
  const all = [...items];
  for (const { item, index } of leaving) {
    if (!all.some(({ id }) => id === item.id)) all.splice(index, 0, item);
  }
  return all;
}

function daysToNext(list: FamilyList, product: string): number {
  const now = Date.now();
  const next = list.forecast(product, now);
  if (next.state !== "ready") return 0;
  return Math.max(1, daysBetween(now, next.runsOutAt - DAY));
}
