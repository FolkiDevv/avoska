import { LineIcon } from "@/shared/ui/line-icon";
import { useList, useScreens } from "../../model/home-context";
import { Picture, pictureOf } from "../picture/picture";
import "./product-picture.css";

/** The big picture of a product. A tap opens the photo, or offers to take one. */
export function ProductPicture({ product }: { product: string }) {
  const list = useList();
  const screens = useScreens();
  const picture = pictureOf(list, product);
  const hasPhoto = picture.photo !== undefined;
  return (
    <button
      type="button"
      className="product-picture"
      aria-label={hasPhoto ? "Открыть фото" : "Сменить картинку"}
      onClick={() => screens.open({ type: hasPhoto ? "photo" : "look", product })}
    >
      <Picture {...picture} size="large" />
      <i>
        <LineIcon name={hasPhoto ? "zoom" : "camera"} />
      </i>
    </button>
  );
}
