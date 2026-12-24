import { addAgain, type FamilyList, type ShelfItem } from "@avoska/domain";
import {
  type ComponentProps,
  type ReactNode,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Emoji } from "@/shared/ui/emoji";
import { buzz } from "../../lib/buzz";
import { ago, amount, titleOf } from "../../lib/words";
import { useHome, useToday } from "../../model/home-context";
import { avatarOf } from "../avatar/avatar";
import { pictureOf, Tile } from "../picture/picture";
import { ShelfCard } from "./shelf-card";
import "./shelf.css";

export function Shelf() {
  const { list, screens, session } = useHome();
  const today = useToday();
  const [sort, setSort] = useState<"departments" | "recent">("departments");
  const now = useSyncExternalStore(list.subscribe, () => list.revision);
  // The shelf may hold hundreds of cards. It follows the cart a moment later and never slows it.
  const revision = useDeferredValue(now);

  const open = useCallback(
    (product: string) => screens.open({ type: "product", product }),
    [screens],
  );
  const view = useCallback(
    (product: string) => screens.open({ type: "photo", product }),
    [screens],
  );
  const put = useCallback(
    (product: string) => {
      buzz();
      const undo = addAgain(list, product, { member: session.member, now: Date.now() });
      screens.notify(`${titleOf(list, product)}: добавлено в Корзину`, undo);
    },
    [list, screens, session.member],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: the list changes in place, `revision` tells when
  const items = useMemo(() => list.shelf(), [list, revision]);
  const count = usePieces(items.length, sort);

  // A new `items` comes with every change of the list, so the cards follow it.
  return useMemo(() => {
    if (items.length === 0) {
      return (
        <div className="blank">
          <Tile tint="#E3EFFC">
            <Emoji name="glass_of_milk" />
          </Tile>
          <h2>На Полке пусто</h2>
          <p>Отметьте покупку в Корзине, и она появится здесь.</p>
        </div>
      );
    }
    const suggested = new Set(list.suggestions(today).map(({ product }) => product));
    // The first `count` cards in the order they stand, across the departments.
    let left = count;
    const cards = (shown: readonly ShelfItem[]) => {
      const part = shown.slice(0, left);
      left -= part.length;
      return part.map((item) =>
        card(list, item, today, suggested, { onOpen: open, onView: view, onPut: put }),
      );
    };
    return (
      <>
        <fieldset className="sorting" aria-label="Порядок">
          <button
            type="button"
            aria-pressed={sort === "departments"}
            onClick={() => setSort("departments")}
          >
            По отделам
          </button>
          <button type="button" aria-pressed={sort === "recent"} onClick={() => setSort("recent")}>
            Недавние
          </button>
        </fieldset>
        {sort === "recent" ? (
          <section className="group">
            <ul className="cards">{cards(items)}</ul>
          </section>
        ) : (
          list.byDepartment(items).map(
            ({ department, items: shown }) =>
              left > 0 && (
                <section key={department.id} className="group">
                  <h2>{department.name}</h2>
                  <ul className="cards">{cards(shown)}</ul>
                </section>
              ),
          )
        )}
      </>
    );
  }, [list, items, count, today, sort, open, view, put]);
}

/**
 * Cards come a piece at a time. All of them in one commit hold a slow phone for half a second, and
 * a tap in that time waits; between short pieces it is answered at once. The first piece fills
 * more than a screen, and a new order starts again from it.
 */
const PIECE = 24;

function usePieces(total: number, order: string): number {
  const [shown, setShown] = useState({ order, count: PIECE });
  const count = shown.order === order ? shown.count : PIECE;
  useEffect(() => {
    if (count >= total) return;
    const timer = setTimeout(() =>
      startTransition(() => setShown({ order, count: count + PIECE })),
    );
    return () => clearTimeout(timer);
  }, [count, total, order]);
  return count;
}

function card(
  list: FamilyList,
  item: ShelfItem,
  today: number,
  suggested: ReadonlySet<string>,
  actions: Pick<ComponentProps<typeof ShelfCard>, "onOpen" | "onView" | "onPut">,
): ReactNode {
  const { product } = item;
  const { name, kind } = list.name(product);
  const group = list.anyKindWillDo(product) ? list.kinds(product) : [product];
  const next = list.forecast(product, today);
  const runsOut = next.state === "ready" && next.due && !group.some((id) => list.inCart(id));
  const by = avatarOf(list, item.by);
  return (
    <ShelfCard
      key={product}
      product={product}
      name={name}
      kind={kind}
      bought={ago(item.at, today)}
      amount={amount(item)}
      {...pictureOf(list, product)}
      by={by.name}
      byColor={by.color}
      inCart={list.inCart(product) !== undefined || suggested.has(product)}
      runsOut={runsOut && list.mayGetSuggested(product)}
      {...actions}
    />
  );
}
