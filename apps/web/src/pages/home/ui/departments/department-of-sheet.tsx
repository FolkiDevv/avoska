import { setDepartment } from "@avoska/domain";
import { Emoji } from "@/shared/ui/emoji";
import { useList, useScreens } from "../../model/home-context";
import { tintStyle } from "../picture/picture";
import { Sheet, useSheet } from "../sheet/sheet";

/** Chooses the department of one product. */
export function DepartmentOfSheet({ product }: { product: string }) {
  const list = useList();
  const screens = useScreens();
  const { close } = useSheet();
  const current = list.departmentOf(product).id;
  return (
    <Sheet label="Выберите отдел">
      <div className="chips">
        {list.departments().map(({ id, name, tint, icon }) => (
          <button
            key={id}
            type="button"
            className="chip"
            style={tintStyle(tint)}
            aria-pressed={id === current}
            onClick={() => {
              setDepartment(list, product, id);
              close();
            }}
          >
            <Emoji name={icon} />
            {name}
          </button>
        ))}
        <button
          type="button"
          className="chip"
          onClick={() => screens.open({ type: "department", product })}
        >
          Новый отдел
        </button>
      </div>
      <button type="button" className="link" onClick={() => screens.open({ type: "departments" })}>
        Настроить отделы
      </button>
    </Sheet>
  );
}
