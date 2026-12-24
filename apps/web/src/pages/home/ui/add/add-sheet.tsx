import {
  addAgain,
  addDraft,
  type CartItem,
  type Draft,
  type FamilyList,
  fullName,
  interpret,
  MAX_KIND,
  nameKey,
  removeFromCart,
  switchKind,
} from "@avoska/domain";
import { type KeyboardEvent, useRef, useState } from "react";
import { Emoji } from "@/shared/ui/emoji";
import { LineIcon } from "@/shared/ui/line-icon";
import { buzz } from "../../lib/buzz";
import { ago, amount, titleOf } from "../../lib/words";
import { useAuthor, useList, useScreens, useToday } from "../../model/home-context";
import { Picture, pictureOf, tintStyle } from "../picture/picture";
import { ProductPicture } from "../product/product-picture";
import { QuantityEditor } from "../quantity/quantity-editor";
import { Sheet, useSheet } from "../sheet/sheet";
import "./add-sheet.css";

const MAX_TEXT = 80;
const OFTEN = 8;
const MATCHES = 4;

/** One field for everything: Enter adds at once, and the details of the last product lie below. */
export function AddSheet({ text: given = "" }: { text?: string }) {
  const list = useList();
  const author = useAuthor();
  const { close } = useSheet();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(given);
  /** What was added while the sheet is open, the last one first. */
  const [added, setAdded] = useState<readonly string[]>([]);
  const [opened, setOpened] = useState<string>();
  const draft = interpret(list, text);

  const add = (product: string) => {
    buzz();
    setAdded((all) => [product, ...all.filter((other) => other !== product)]);
    setOpened(product);
    setText("");
    field.current?.focus();
  };
  const addProduct = (product: string) => {
    addAgain(list, product, author());
    add(list.canonical(product));
  };

  return (
    <Sheet
      label="Что купить?"
      done="Готово"
      tall
      focusOn={field}
      pinned={
        <form
          className="ask"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft) add(addDraft(list, draft, author()));
            else close();
          }}
        >
          <input
            ref={field}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label="Что купить"
            placeholder="Например, молоко 2 л"
            maxLength={MAX_TEXT}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="done"
          />
          <button type="submit" aria-label="Добавить" disabled={!draft}>
            <LineIcon name="plus" />
          </button>
        </form>
      }
    >
      {draft ? (
        <Matches
          draft={draft}
          onAdd={() => add(addDraft(list, draft, author()))}
          onPick={addProduct}
        />
      ) : (
        <>
          {added.map((product) => {
            const item = list.inCart(product);
            if (!item) return null;
            return product === opened ? (
              // The key stays when the brand changes, so a tap that ends the typing reaches its button.
              <Added
                key="opened"
                item={item}
                onRemove={() => {
                  removeFromCart(list, product);
                  const rest = added.filter((other) => other !== product);
                  setAdded(rest);
                  setOpened(rest[0]);
                }}
                onKind={(kind) => {
                  const next = switchKind(list, product, kind, author());
                  // The other brand may already be among the added ones.
                  setAdded([...new Set(added.map((other) => (other === product ? next : other)))]);
                  setOpened(next);
                }}
                onDone={() => field.current?.focus()}
              />
            ) : (
              <Option
                key={product}
                product={product}
                note={amount(item)}
                onClick={() => setOpened(product)}
              />
            );
          })}
          <Often onPick={addProduct} />
        </>
      )}
    </Sheet>
  );
}

/** What the typed text means, and products from the history that look like it. */
function Matches({
  draft,
  onAdd,
  onPick,
}: {
  draft: Draft;
  onAdd: () => void;
  onPick: (product: string) => void;
}) {
  const list = useList();
  const today = useToday();
  const { name, kind } = draft.name;
  const guess = list.guess(draft.name);
  const picture = draft.product
    ? pictureOf(list, draft.product)
    : { photo: undefined, icon: guess.icon, tint: guess.department.tint, letter: name.charAt(0) };
  const matches = similar(list, draft);
  return (
    <>
      <button type="button" className="option" data-main onClick={onAdd}>
        <Picture {...picture} size="small" />
        <span className="option-text">
          <span className="name">{name}</span>
          {kind && <span className="kind">{kind}</span>}
          <span className="about">{amount(draft)}</span>
        </span>
        <b>{draft.product && list.inCart(draft.product) ? "Уже в Корзине" : "Добавить"}</b>
      </button>
      {matches.length > 0 && <h3>Уже покупали</h3>}
      {matches.map((product) => {
        const last = list.lastPurchase(product);
        const note = list.inCart(product) ? "в Корзине" : last ? ago(last.at, today) : "";
        return (
          <Option key={product} product={product} note={note} onClick={() => onPick(product)} />
        );
      })}
    </>
  );
}

function similar(list: FamilyList, draft: Draft): string[] {
  const typed = nameKey(fullName(draft.name)).split(" ");
  return list
    .products()
    .filter((product) => {
      const words = nameKey(fullName(list.name(product))).split(" ");
      return (
        product !== draft.product &&
        typed.every((part) => words.some((word) => word.startsWith(part)))
      );
    })
    .slice(0, MATCHES);
}

function Option({
  product,
  note,
  onClick,
}: {
  product: string;
  note: string;
  onClick: () => void;
}) {
  const list = useList();
  const { name, kind } = list.name(product);
  return (
    <button type="button" className="option" onClick={onClick}>
      <Picture {...pictureOf(list, product)} size="small" />
      <span className="option-text">
        <span className="name">{name}</span>
        {kind && <span className="kind">{kind}</span>}
      </span>
      <small>{note}</small>
    </button>
  );
}

/** The details of a product that is already in the cart. Nothing here has to be filled in. */
function Added({
  item,
  onRemove,
  onKind,
  onDone,
}: {
  item: CartItem;
  onRemove: () => void;
  onKind: (kind: string) => void;
  onDone: () => void;
}) {
  const list = useList();
  const screens = useScreens();
  const { product } = item;
  const { name, kind } = list.name(product);
  const department = list.departmentOf(product);
  const others = list
    .kinds(product)
    .filter((other) => other !== product && list.name(other).kind && !list.inCart(other))
    .slice(0, MATCHES);
  const save = (typed: string) => {
    if (typed.trim() !== kind) onKind(typed);
  };
  return (
    <section className="added">
      <div className="added-head">
        <ProductPicture product={product} />
        <div className="added-title">
          <span className="name">{name}</span>
          {kind && <span className="kind">{kind}</span>}
          <span className="added-done">Добавлено</span>
        </div>
        <button type="button" className="link danger" onClick={onRemove}>
          Убрать
        </button>
      </div>
      <QuantityEditor item={item} />
      {others.length > 0 && (
        <div className="chips">
          {others.map((other) => (
            <button
              key={other}
              type="button"
              className="chip"
              onClick={() => onKind(list.name(other).kind)}
            >
              {list.name(other).kind}
            </button>
          ))}
        </div>
      )}
      <input
        key={product}
        className="field"
        aria-label="Марка, вид или сорт"
        placeholder="Марка, вид или сорт"
        defaultValue={kind}
        maxLength={MAX_KIND}
        autoComplete="off"
        enterKeyHint="done"
        onBlur={(event) => save(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "Enter") onDone();
        }}
      />
      <button
        type="button"
        className="way"
        onClick={() => screens.open({ type: "department-of", product })}
      >
        <span>Отдел</span>
        <small>{department.id === "other" ? "Выбрать" : department.name}</small>
        <LineIcon name="next" />
      </button>
    </section>
  );
}

function Often({ onPick }: { onPick: (product: string) => void }) {
  const list = useList();
  const today = useToday();
  const suggested = new Set(list.suggestions(today).map(({ product }) => product));
  const often = list
    .shelf()
    .filter(({ product }) => !list.inCart(product) && !suggested.has(product))
    // The shelf is sorted by time, so among equals the one bought later stays first.
    .toSorted((a, b) => list.history(b.product).length - list.history(a.product).length)
    .slice(0, OFTEN);
  if (often.length === 0) return null;
  return (
    <>
      <h3>Часто покупаете</h3>
      <div className="chips">
        {often.map(({ product }) => {
          const { icon, tint } = pictureOf(list, product);
          return (
            <button
              key={product}
              type="button"
              className="chip"
              style={tintStyle(tint)}
              onClick={() => onPick(product)}
            >
              {icon && <Emoji name={icon} />}
              {titleOf(list, product)}
            </button>
          );
        })}
      </div>
    </>
  );
}
