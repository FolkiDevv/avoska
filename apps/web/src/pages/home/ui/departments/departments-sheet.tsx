import { moveDepartment } from "@avoska/domain";
import { Emoji } from "@/shared/ui/emoji";
import { LineIcon } from "@/shared/ui/line-icon";
import { buzz } from "../../lib/buzz";
import { useList, useScreens } from "../../model/home-context";
import { Tile } from "../picture/picture";
import { Sheet } from "../sheet/sheet";
import "./departments-sheet.css";

/** The order of departments is the way the family walks through its shop. */
export function DepartmentsSheet() {
  const list = useList();
  const screens = useScreens();
  const departments = list.departments();
  const move = (id: string, step: -1 | 1) => {
    buzz();
    moveDepartment(list, id, step);
  };
  return (
    <Sheet label="Отделы магазина">
      <p className="dim">Расставьте их так, как вы идёте по магазину. Список общий для семьи.</p>
      <ul className="departments">
        {departments.map(({ id, name, tint, icon }, index) => (
          <li key={id}>
            <button
              type="button"
              className="department-open"
              aria-label={`Изменить отдел: ${name}`}
              onClick={() => screens.open({ type: "department", id })}
            >
              <Tile tint={tint} size="small">
                <Emoji name={icon} />
              </Tile>
              <span>{name}</span>
            </button>
            <button
              type="button"
              className="department-move"
              aria-label={`Выше: ${name}`}
              disabled={index === 0}
              onClick={() => move(id, -1)}
            >
              <LineIcon name="up" />
            </button>
            <button
              type="button"
              className="department-move"
              aria-label={`Ниже: ${name}`}
              disabled={index === departments.length - 1}
              onClick={() => move(id, 1)}
            >
              <LineIcon name="down" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="primary wide"
        onClick={() => screens.open({ type: "department" })}
      >
        Добавить отдел
      </button>
    </Sheet>
  );
}
