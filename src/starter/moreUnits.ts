import type { Prisma } from "../generated/prisma/client.js";
import type { UNITS } from "./lists.js";

// The app only offers the units that work with an ingredient. Weights, and
// volumes when they make sense, are always offered; "a knob" or "a handful" only
// when the ingredient has that unit. These complete the starter pack, by French
// name.

type UnitCode = (typeof UNITS)[number]["code"];

const LETTUCES = ["Laitue", "Laitue iceberg", "Laitue romaine"];
const OILS = [
  "Huile d'olive", "Huile de tournesol", "Huile de colza", "Huile de sésame", "Huile de noix", "Huile d'arachide",
  "Huile de pépins de raisin", "Huile d'avocat", "Huile de noisette", "Huile de lin", "Huile à la truffe",
];
const VINEGARS = ["Vinaigre de vin", "Vinaigre balsamique", "Vinaigre de cidre", "Vinaigre de riz", "Vinaigre de xérès", "Vinaigre blanc"];
const CITRUS_JUICES = ["Jus de citron", "Jus de citron vert"];
const SAUCES = ["Sauce soja", "Sauce soja sucrée", "Tamari", "Sauce ponzu", "Nuoc-mâm", "Sauce Worcestershire", "Tabasco"];
const WINES = ["Vin blanc sec", "Vin rouge", "Vin rosé", "Vin mousseux", "Cidre brut"];
const BEERS = ["Bière blonde", "Bière brune"];
const SPIRITS = ["Rhum", "Cognac", "Porto", "Marsala", "Vermouth", "Whisky", "Vodka", "Tequila", "Kirsch", "Calvados", "Pastis"];
const SOFT_DRINKS = [
  "Eau", "Eau pétillante", "Eau de coco", "Jus d'orange", "Jus de pomme", "Jus d'ananas", "Jus de tomate", "Jus de raisin", "Jus de pamplemousse",
  "Cola", "Limonade", "Lait", "Lait entier", "Lait écrémé", "Lait d'amande", "Lait de soja", "Lait d'avoine",
];
const HERBS = ["Persil", "Coriandre fraîche", "Ciboulette", "Aneth", "Estragon frais", "Cerfeuil", "Basilic", "Menthe", "Basilic thaï"];
const SMALL_FRUIT = ["Framboise", "Myrtille", "Mûre", "Groseille", "Cassis", "Fraise", "Cerise", "Raisin", "Canneberge fraîche"];
const NUTS = ["Amande", "Noix", "Noisette", "Noix de cajou", "Noix de pécan", "Pistache", "Cacahuète", "Pignon de pin", "Amandes effilées"];
const SLICED_CHEESES = [
  "Mozzarella", "Mozzarella fumée", "Emmental", "Comté", "Gruyère", "Cheddar", "Raclette", "Brie", "Fromage de chèvre", "Halloumi", "Provolone",
  "Fontina", "Manchego", "Fromage de brebis", "Gouda", "Edam", "Mimolette", "Cantal", "Tomme de Savoie", "Morbier", "Beaufort", "Abondance",
];

export const MORE_UNITS: Partial<Record<UnitCode, string[]>> = {
  knob: ["Beurre", "Beurre demi-sel", "Beurre clarifié", "Margarine", "Margarine végétale", "Saindoux", "Graisse de canard", "Huile de coco"],
  drizzle: [...OILS, ...VINEGARS, ...CITRUS_JUICES, "Crème liquide", "Miel", "Sirop d'érable", "Sirop d'agave", "Crème de balsamique"],
  dash: [...SAUCES, ...VINEGARS, ...CITRUS_JUICES, ...SPIRITS, "Lait", "Lait entier", "Crème liquide"],
  pinch: ["Sucre", "Sucre roux", "Gros sel", "Levure chimique", "Graines de sésame", "Zaatar"],
  glass: [...WINES, ...BEERS, ...SOFT_DRINKS],
  bottle: [...WINES, ...BEERS],
  handful: [
    ...HERBS, ...SMALL_FRUIT, ...NUTS, "Épinard", "Chou kale", "Blette", "Cresson", "Oseille", "Germes de soja", "Haricot vert", "Petit pois frais",
    "Raisin sec", "Cranberry séchée", "Pépites de chocolat", "Champignon de Paris", "Tomate cerise", "Olive verte", "Olive noire", "Lardons",
  ],
  leaf: [...LETTUCES, "Chou vert", "Chou blanc", "Chou chinois", "Chou kale", "Blette", "Épinard", "Endive", "Pak choï"],
  head: ["Ail"],
  stalk: ["Céleri branche", "Citronnelle", "Rhubarbe", "Oignon nouveau"],
  bunch: ["Radis", "Oignon nouveau", "Carotte", "Navet", "Betterave", "Blette", "Chou kale", "Oseille", "Épinard"],
  slice: [
    ...SLICED_CHEESES, "Baguette", "Citron", "Citron vert", "Orange", "Ananas", "Ananas en conserve", "Tomate", "Concombre", "Aubergine", "Gingembre frais",
    "Saumon", "Rôti de bœuf", "Rôti de porc", "Rôti de dinde", "Lard fumé",
  ],
  packet: ["Pâtes", "Spaghetti", "Riz", "Chips", "Chips de maïs", "Lardons", "Pâte feuilletée"],
};

/** Adds those an ingredient doesn't have yet. Its default unit stays the same. */
export async function addMoreUnits(prisma: Prisma.TransactionClient) {
  const names = [...new Set(Object.values(MORE_UNITS).flat())];
  const units = await prisma.unit.findMany({ where: { code: { in: Object.keys(MORE_UNITS) } }, select: { id: true, code: true } });
  const ingredients = await prisma.ingredientTranslation.findMany({
    where: { name: { in: names }, language: { code: { startsWith: "fr", mode: "insensitive" } } },
    select: { name: true, ingredientId: true },
  });
  await prisma.ingredientUnit.createMany({
    data: units.flatMap(({ id, code }) =>
      ingredients
        .filter(({ name }) => MORE_UNITS[code as UnitCode]!.includes(name))
        .map(({ ingredientId }) => ({ ingredientId, unitId: id, isDefault: false }))),
    skipDuplicates: true,
  });
}
