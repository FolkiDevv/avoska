import {
  capitalize,
  MAX_DEPARTMENT,
  normalizeName,
  OTHER_DEPARTMENT,
  removeDepartment,
  saveDepartment,
  setDepartment,
} from "@avoska/domain";
import { useId, useState } from "react";
import { useList, useScreens } from "../../model/home-context";
import { IconGrid } from "../icon-grid/icon-grid";
import { tintStyle } from "../picture/picture";
import { Sheet, useSheet } from "../sheet/sheet";

const TINTS = [
  ...["#E4F5E1", "#DFF3EC", "#DCF2F7", "#E3EFFC", "#E2E9FD"],
  ...["#EAE5FA", "#F9E4F0", "#FCE5E3", "#FBEBD6", "#FBF0CF"],
];

/** A new department, or the one with `id`. A `product` that needed the new one moves there. */
export function DepartmentSheet({ id, product }: { id?: string; product?: string }) {
  const list = useList();
  const screens = useScreens();
  const { close } = useSheet();
  const field = useId();
  const departments = list.departments();
  const [draft, setDraft] = useState(
    () =>
      departments.find((department) => department.id === id) ?? {
        name: "",
        tint: TINTS[departments.length % TINTS.length] ?? "",
        icon: "package",
      },
  );
  const label = id ? "Отдел" : "Новый отдел";

  const save = () => {
    const name = capitalize(draft.name.trim());
    const key = normalizeName(name);
    if (key === "") {
      screens.notify("Введите название отдела");
      return;
    }
    if (departments.some((other) => other.id !== id && normalizeName(other.name) === key)) {
      screens.notify("Такой отдел уже есть");
      return;
    }
    const { tint, icon } = draft;
    const saved = saveDepartment(list, { name, tint, icon, ...(id && { id }) });
    if (product) setDepartment(list, product, saved);
    close();
  };

  return (
    <Sheet label={label}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="field-label" htmlFor={field}>
          Название
        </label>
        <div className="field-line">
          <input
            id={field}
            className="field"
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            maxLength={MAX_DEPARTMENT}
            autoComplete="off"
          />
          <button type="submit" className="primary">
            Сохранить
          </button>
        </div>
      </form>
      <h3>Цвет</h3>
      <div className="tints">
        {TINTS.map((tint, index) => (
          <button
            key={tint}
            type="button"
            style={tintStyle(tint)}
            aria-label={`Цвет ${index + 1}`}
            aria-pressed={tint === draft.tint}
            onClick={() => setDraft({ ...draft, tint })}
          />
        ))}
      </div>
      <h3>Значок</h3>
      <IconGrid chosen={draft.icon} onChoose={(icon) => setDraft({ ...draft, icon })} />
      {id === OTHER_DEPARTMENT && (
        <p className="dim">Этот отдел нельзя удалить: сюда попадает всё, чему не нашлось места.</p>
      )}
      {id && id !== OTHER_DEPARTMENT && (
        <button
          type="button"
          className="link danger"
          onClick={() => {
            const undo = removeDepartment(list, id);
            close();
            screens.notify(`Отдел «${draft.name}» удалён, товары переехали`, undo);
          }}
        >
          Удалить отдел
        </button>
      )}
    </Sheet>
  );
}
