import { normalizeName } from "./normalize-name";
import type { Unit } from "./quantity";

export type Recognized = { icon?: string; department?: string };

/** Words that tell food from a tin or a jar from the fresh one. */
const CANNED = "консерв/банк/собственн";
const PICKLED = `солен/малосол/квашен/маринован/бочков/${CANNED}`;

/**
 * Icon, department and the beginnings of words that give them away. `a/b+c` needs two words: one
 * that begins with "a" or "b" and one with "c". The first matching line wins, so special cases
 * stand above general ones: "томатная паста" is not a tomato.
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
canned_fish|dry|шпрот сардин сайр кильк печень+треск ${CANNED}+рыб/тунец/тунц/лосос/горбуш/скумбр
squash_caviar|dry|кабачков/баклажан/овощ/гриб/свекол/морков+икр
red_caviar|fish|икр
pickled_cucumbers|dry|корнишон соленья соления ${PICKLED}+огур
pickled_tomatoes|dry|${PICKLED}+помидор/томаты/томатов
pickled_mushrooms|dry|${PICKLED}+гриб/шампин/опят/маслят/грузд
leafy_green|veg|пекин/морск/цветн/брюссел+капуст
sauerkraut|dry|${PICKLED}+капуст
canned_corn|dry|${CANNED}+кукуруз
canned_beans|dry|${CANNED}/томатн+фасол
canned_meat|dry|тушенк паштет ${CANNED}+мяс/говяд/свин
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
condensed_milk|dry|сгущ молок+сгущ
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
cheese_wedge|milk|сыр+колбасн
minced_meat|meat|фарш
smoked_sausage|meat|салями сервелат краковск копчен/сырокопчен/полукопчен/сыровял/варенокопчен/салями/сервелат/краковск+колбас
boiled_sausage|meat|колбас докторск
frankfurters|meat|сосис сардел шпикач
ham|meat|ветчин буженин карбонад
bacon|meat|бекон грудинк
poultry_leg|meat|кури цыпл индей филе окороч
meat_on_bone|meat|ребр
hamburger|meat|котлет
cut_of_meat|meat|мяс говяд свин баран стейк
ketchup|dry|кетчуп
mayonnaise|dry|майонез
pea_pod|veg|струч/свеж/молод/заморож+горох/горошек
canned_peas|dry|горошек ${CANNED}+горох
canned_food|dry|консерв томатн
sunflower_oil|dry|подсолн растит+масл
olive|dry|оливк маслин
glass_of_milk|milk|молок кефир сливки сливок ряженк
cottage_cheese|milk|творог
sour_cream|milk|сметан
bowl_with_spoon|milk|йогурт
cheese_wedge|milk|сыр моцарел пармез
butter|milk|масло сливочн маргарин
spaghetti|dry|макарон спагет паст лапш вермиш
flour|dry|мука муки
cooked_rice|dry|рис
buckwheat|dry|греча гречк гречнев
oatmeal|dry|овсян геркулес
millet|dry|пшено пшена пшенк пшенн
pearl_barley|dry|перлов
semolina|dry|манка манки манку манн
sheaf_of_rice|dry|хлопья пшениц отруб
salt|dry|соль приправ специ
honey_pot|dry|мед
peanuts|dry|орех арахис миндал фундук
jam|dry|джем варень повидл
jar|dry|соус горчиц нутелл
pot_of_food|dry|суп бульон
lentils|dry|чечев
chickpeas|dry|нут
beans|dry|фасол
dried_peas|dry|горох
groats|dry|крупа крупы булгур кускус киноа полба ячнев
sugar|dry|сахар
|dry|уксус дрожж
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
leafy_green|veg|салат шпинат рукол
cabbage|veg|капуст
beetroot|veg|свекл свекол
zucchini|veg|кабач цукин
radish|veg|редис
pumpkin|veg|тыкв
hot_pepper|veg|чили
bell_pepper|veg|перец перц
ginger_root|veg|имбир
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
strawberry|veg|клубник
raspberry|veg|малин
plum|veg|слив
watermelon|veg|арбуз
peach|veg|персик абрикос нектарин
cherries|veg|вишн череш
pineapple|veg|ананас
kiwi_fruit|veg|киви
mango|veg|манго
blueberries|veg|черник голубик смородин
herbs|veg|зелен укроп петруш кинз
lard|meat|сало
|meat|печень
bouquet|other|цветы букет
potted_plant|other|рассад
wrapped_gift|other|подар`
  .trim()
  .split("\n")
  .map((line) => {
    const [icon = "", department = "", stems = ""] = line.split("|");
    const signs = stems.split(" ").map((sign) => sign.split("+").map((part) => part.split("/")));
    return { icon, department, signs };
  });

const FROZEN = "заморож";
/** "Блины с икрой" are pancakes: a filling only helps, like the kind does. */
const FILLING = /\sсо?\s.*/i;

type Found = Recognized & { frozen?: boolean };

/** Screens ask about the same names again and again. Typing adds new ones, so the size is limited. */
const seen = new Map<string, Found>();
const MAX_SEEN = 2000;

/** The words of the kind count only next to a word of the name: "огурцы" that are "солёные". */
function lookUp(name: string, kind = ""): Found {
  const key = `${normalizeName(name)}\n${normalizeName(kind)}`;
  const known = seen.get(key);
  if (known) return known;
  const words = wordsOf(name);
  const all = [...words, ...wordsOf(kind)];
  const rule = RULES.find(({ signs }) =>
    signs.some(
      (parts) =>
        parts.some((part) => hasWord(words, part)) && parts.every((part) => hasWord(all, part)),
    ),
  );
  const found: Found = {};
  if (rule?.icon) found.icon = rule.icon;
  const frozen = hasWord(words, [FROZEN]);
  if (frozen) found.frozen = true;
  if (frozen || rule) found.department = frozen ? "ice" : (rule?.department ?? "");
  if (seen.size >= MAX_SEEN) seen.clear();
  seen.set(key, found);
  return found;
}

function wordsOf(text: string): string[] {
  return normalizeName(text).split(/[^a-zа-я0-9]+/);
}

function hasWord(words: readonly string[], stems: readonly string[]): boolean {
  return words.some((word) => stems.some((stem) => word.startsWith(stem)));
}

/** Guesses the icon and the department. The name decides, the brand or kind only helps. */
export function recognize(name: string, kind = ""): Recognized {
  const all = `${name} ${kind}`;
  const byName = lookUp(name.replace(FILLING, ""), all);
  const byAll = lookUp(all);
  const icon = byName.icon ?? byAll.icon;
  // "Клубника замороженная" lies in the freezer, "сыр для пиццы" does not.
  const department = byAll.frozen ? "ice" : (byName.department ?? byAll.department);
  return { ...(icon && { icon }), ...(department && { department }) };
}

/** Icons that belong to a department, to offer them first. */
export function iconsOf(department: string): string[] {
  const rules = RULES.filter((rule) => rule.department === department && rule.icon);
  return [...new Set(rules.map(({ icon }) => icon))];
}

const BY_ICON: Partial<Record<Unit, string[]>> = {
  l: ["glass_of_milk", "droplet", "beverage_box", "cup_with_straw"],
  pc: [
    ...["avocado", "lemon", "lime", "garlic", "leafy_green", "pineapple", "watermelon", "melon"],
    ...["coconut", "kiwi_fruit", "mango", "ginger_root", "broccoli", "egg", "wine_glass"],
    ...["beer_mug", "bottle_with_popping_cork", "cabbage", "herbs"],
  ],
  pack: ["bacon", "ham", "boiled_sausage", "smoked_sausage", "frankfurters", "red_caviar"],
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
