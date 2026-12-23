import { normalizeName } from "./normalize-name";
import type { Unit } from "./quantity";

export type Recognized = { icon?: string; department?: string };

/**
 * Icon, department and the beginnings of words that give them away. The first matching line wins,
 * so special cases stand above general ones: "томатная паста" is not a tomato.
 */
const RULES = `
baby_bottle|kids|подгуз памперс детск
teddy_bear|kids|игруш
cat_face|pets|кош наполнит
dog_face|pets|собак собач
paw_prints|pets|корм
toothbrush|home|зубн
soap|home|мыло стирал порошок
roll_of_paper|home|туалет салфет полотен бумаг
lotion_bottle|home|шампун гель кондиц крем лосьон средство
sponge|home|губк
wastebasket|home|мусор пакеты
battery|home|батарей
bubbles|home|моющ чистящ отбелив
broom|home|швабр веник
razor|home|бритв станки
pill|home|таблет витамин лекарств
adhesive_bandage|home|пластыр
candle|home|свеч
fork_and_knife|home|посуд
light_bulb|home|лампоч
shrimp|fish|кревет
squid|fish|кальмар
crab|fish|краб
oyster|fish|мидии устриц
sushi|fish|суши роллы
fish|fish|рыб лосос семг форел треск минта скумбр селед тунец хек
dumpling|ice|пельмен вареник хинкал манты
pizza|ice|пицц
pancakes|ice|блин
ice_cream|ice|морожен пломбир
chocolate_bar|sweet|шоколад
cookie|sweet|печенье пряник
waffle|sweet|вафл
lollipop|sweet|леден
candy|sweet|конфет мармелад пастил зефир
shortcake|sweet|торт пирож
cupcake|sweet|кекс маффин
pie|sweet|пирог
popcorn|sweet|попкорн
french_fries|sweet|чипс
doughnut|sweet|пончик
|sweet|сухарик снек
grapes|veg|виноград
beverage_box|drink|сок соки морс
cup_with_straw|drink|лимонад кола газиров квас
droplet|drink|вода воды минерал
hot_beverage|drink|кофе какао
teacup_without_handle|drink|чай
bottle_with_popping_cork|drink|шампанск
wine_glass|drink|вино
beer_mug|drink|пиво
egg|milk|яйц яиц
poultry_leg|meat|кури цыпл индей филе окороч
bacon|meat|бекон ветчин колбас грудинк
hot_dog|meat|сосис сардел
meat_on_bone|meat|ребр
hamburger|meat|котлет
cut_of_meat|meat|мяс говяд свин фарш баран стейк
canned_food|dry|консерв горошек тушен паштет томатн
olive|dry|оливк маслин подсолн растит
glass_of_milk|milk|молок кефир сливки ряженк
bowl_with_spoon|milk|йогурт творог сметан
cheese_wedge|milk|сыр моцарел пармез
butter|milk|масло сливочн маргарин
spaghetti|dry|макарон спагет паст лапш вермиш
cooked_rice|dry|рис
sheaf_of_rice|dry|греч крупа крупы овсян мука муки пшен перлов булгур хлопья
salt|dry|соль приправ специ
beans|dry|фасол чечев нут
honey_pot|dry|мед
peanuts|dry|орех арахис миндал фундук
jar|dry|соус кетчуп майонез горчиц джем варен
pot_of_food|dry|суп бульон
|dry|сахар уксус дрожж
baguette_bread|bread|батон багет
croissant|bread|круассан булоч булк слойк
flatbread|bread|лаваш лепеш
bagel|bread|бублик баранк сушк
bread|bread|хлеб тост
potato|veg|картоф картош
tomato|veg|помидор томат
cucumber|veg|огур
carrot|veg|морков
onion|veg|лук
garlic|veg|чеснок
broccoli|veg|броккол
leafy_green|veg|капуст салат зелен шпинат укроп петруш кинз рукол
hot_pepper|veg|чили
bell_pepper|veg|перец перц
ginger_root|veg|имбир
pea_pod|veg|горох
lime|veg|лайм
coconut|veg|кокос
melon|veg|дын
eggplant|veg|баклаж
ear_of_corn|veg|кукуруз
mushroom|veg|гриб шампин
avocado|veg|авокад
banana|veg|банан
red_apple|veg|яблок яблоч
pear|veg|груш
tangerine|veg|мандарин апельсин
lemon|veg|лимон
strawberry|veg|клубник малин
watermelon|veg|арбуз
peach|veg|персик абрикос нектарин
cherries|veg|вишн череш
pineapple|veg|ананас
kiwi_fruit|veg|киви
mango|veg|манго
blueberries|veg|черник голубик смородин
|veg|свекл кабач редис тыкв слив
|meat|сало печень
bouquet|other|цветы букет
potted_plant|other|рассад
wrapped_gift|other|подар`
  .trim()
  .split("\n")
  .map((line) => {
    const [icon = "", department = "", stems = ""] = line.split("|");
    return { icon, department, stems: stems.split(" ") };
  });

const FROZEN = "заморож";

type Found = Recognized & { frozen?: boolean };

/** Screens ask about the same names again and again. Typing adds new ones, so the size is limited. */
const seen = new Map<string, Found>();
const MAX_SEEN = 2000;

function lookUp(text: string): Found {
  const key = normalizeName(text);
  const known = seen.get(key);
  if (known) return known;
  const words = key.split(/[^a-zа-я0-9]+/);
  const rule = RULES.find(({ stems }) =>
    stems.some((stem) => words.some((word) => word.startsWith(stem))),
  );
  const found: Found = {};
  if (rule?.icon) found.icon = rule.icon;
  const frozen = words.some((word) => word.startsWith(FROZEN));
  if (frozen) found.frozen = true;
  if (frozen || rule) found.department = frozen ? "ice" : (rule?.department ?? "");
  if (seen.size >= MAX_SEEN) seen.clear();
  seen.set(key, found);
  return found;
}

/** Guesses the icon and the department. The name decides, the brand or kind only helps. */
export function recognize(name: string, kind = ""): Recognized {
  const byName = lookUp(name);
  const byAll = kind ? lookUp(`${name} ${kind}`) : byName;
  const icon = byName.icon ?? byAll.icon;
  // "Клубника замороженная" lies in the freezer, "сыр для пиццы" does not.
  const department = byAll.frozen ? "ice" : (byName.department ?? byAll.department);
  return { ...(icon && { icon }), ...(department && { department }) };
}

/** Icons that belong to a department, to offer them first. */
export function iconsOf(department: string): string[] {
  return RULES.filter((rule) => rule.department === department && rule.icon).map(
    ({ icon }) => icon,
  );
}

const BY_ICON: Partial<Record<Unit, string[]>> = {
  l: ["glass_of_milk", "droplet", "beverage_box", "cup_with_straw"],
  pc: [
    ...["avocado", "lemon", "lime", "garlic", "leafy_green", "pineapple", "watermelon", "melon"],
    ...["coconut", "kiwi_fruit", "mango", "ginger_root", "broccoli", "egg", "wine_glass"],
    ...["beer_mug", "bottle_with_popping_cork"],
  ],
  pack: ["bacon", "hot_dog"],
};
const BY_DEPARTMENT = new Map<string, Unit>([
  ...["veg", "meat", "fish"].map((id) => [id, "kg"] as const),
  ...["milk", "dry", "drink", "home", "ice", "kids", "pets"].map((id) => [id, "pack"] as const),
]);

/** The usual quantity of a product nobody has bought yet: kefir comes in litres, eggs in tens. */
export function usualQuantity({ icon, department }: Recognized): { qty: number; unit: Unit } {
  for (const unit of ["l", "pc", "pack"] as const) {
    if (icon && BY_ICON[unit]?.includes(icon)) return { qty: icon === "egg" ? 10 : 1, unit };
  }
  return { qty: 1, unit: BY_DEPARTMENT.get(department ?? "") ?? "pc" };
}
