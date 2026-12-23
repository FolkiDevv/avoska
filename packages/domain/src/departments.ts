export type Department = { id: string; name: string; tint: string; icon: string };

/** Takes everything that has no better place, so it can be renamed but not removed. */
export const OTHER_DEPARTMENT = "other";

/**
 * The starting set, in the order people walk through a shop. Frozen food is near the end, so it
 * does not melt. A family then changes the set as it likes, so ids must never be reused.
 */
export const DEFAULT_DEPARTMENTS: readonly Department[] = [
  { id: "veg", name: "Овощи и фрукты", tint: "#E4F5E1", icon: "leafy_green" },
  { id: "bread", name: "Хлеб и выпечка", tint: "#FBEBD6", icon: "bread" },
  { id: "milk", name: "Молочное и яйца", tint: "#E3EFFC", icon: "glass_of_milk" },
  { id: "meat", name: "Мясо и птица", tint: "#FCE5E3", icon: "cut_of_meat" },
  { id: "fish", name: "Рыба и морепродукты", tint: "#DCF2F7", icon: "fish" },
  { id: "dry", name: "Бакалея", tint: "#FBF0CF", icon: "spaghetti" },
  { id: "sweet", name: "Сладкое и снеки", tint: "#F9E4F0", icon: "cookie" },
  { id: "drink", name: "Чай, кофе, напитки", tint: "#EAE5FA", icon: "beverage_box" },
  { id: "home", name: "Для дома и гигиена", tint: "#DFF3EC", icon: "sponge" },
  { id: "kids", name: "Детям", tint: "#FDE8DB", icon: "baby_bottle" },
  { id: "pets", name: "Животным", tint: "#EFEAE2", icon: "paw_prints" },
  { id: "ice", name: "Заморозка", tint: "#E2E9FD", icon: "dumpling" },
  { id: OTHER_DEPARTMENT, name: "Другое", tint: "#EDEFF2", icon: "shopping_cart" },
];
