import { capitalize, MAX_KIND, MAX_NAME, nameKey, renameProduct } from "@avoska/domain";
import { useId } from "react";
import { useList, useScreens } from "../../model/home-context";
import { Sheet, useSheet } from "../sheet/sheet";

export function NameSheet({ product }: { product: string }) {
  const list = useList();
  const screens = useScreens();
  const { close } = useSheet();
  const nameField = useId();
  const kindField = useId();
  const { name, kind } = list.name(product);

  const save = (data: FormData) => {
    const next = {
      name: capitalize(String(data.get("name")).trim()),
      kind: String(data.get("kind")).trim(),
    };
    if (nameKey(next.name) === "") {
      screens.notify("Введите название товара");
    } else if (renameProduct(list, product, next)) {
      close();
    } else {
      screens.notify("Такой товар уже есть");
    }
  };

  return (
    <Sheet label="Название">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save(new FormData(event.currentTarget));
        }}
      >
        <label className="field-label" htmlFor={nameField}>
          Товар
        </label>
        <input
          id={nameField}
          className="field"
          name="name"
          defaultValue={name}
          maxLength={MAX_NAME}
          autoComplete="off"
        />
        <label className="field-label" htmlFor={kindField}>
          Марка, вид или сорт
        </label>
        <input
          id={kindField}
          className="field"
          name="kind"
          defaultValue={kind}
          maxLength={MAX_KIND}
          placeholder="Например, Jacobs, тёмная обжарка"
          autoComplete="off"
        />
        <button type="submit" className="primary wide">
          Сохранить
        </button>
      </form>
    </Sheet>
  );
}
