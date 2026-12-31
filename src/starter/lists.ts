import type { UnitType } from "../generated/prisma/client.js";

// The starter items of every table except ingredients. `aliases` are other names
// an item may already have in the database: they are never shown.
export type Names = { fr: string; en: string; aliases?: string[] };

export const UNITS = [
  { code: "g", type: "WEIGHT", fr: "g", en: "g", aliases: ["gramme", "gram", "gr"] },
  { code: "kg", type: "WEIGHT", fr: "kg", en: "kg", aliases: ["kilo", "kilogramme", "kilogram"] },
  { code: "ml", type: "VOLUME", fr: "ml", en: "ml", aliases: ["millilitre", "milliliter"] },
  { code: "cl", type: "VOLUME", fr: "cl", en: "cl", aliases: ["centilitre", "centiliter"] },
  { code: "dl", type: "VOLUME", fr: "dl", en: "dl", aliases: ["décilitre", "deciliter"] },
  { code: "l", type: "VOLUME", fr: "l", en: "l", aliases: ["litre", "liter"] },
  { code: "tsp", type: "VOLUME", fr: "c. à café", en: "tsp", aliases: ["cuillère à café", "cac", "c.à.c", "càc", "teaspoon"] },
  { code: "tbsp", type: "VOLUME", fr: "c. à soupe", en: "tbsp", aliases: ["cuillère à soupe", "cas", "c.à.s", "càs", "tablespoon"] },
  { code: "pinch", type: "VOLUME", fr: "pincée", en: "pinch" },
  { code: "piece", type: "QUANTITY", fr: "pièce", en: "piece", aliases: ["unité", "unit"] },
  { code: "clove", type: "QUANTITY", fr: "gousse", en: "clove" },
  { code: "slice", type: "QUANTITY", fr: "tranche", en: "slice" },
  { code: "bunch", type: "QUANTITY", fr: "botte", en: "bunch", aliases: ["bouquet"] },
  { code: "sprig", type: "QUANTITY", fr: "brin", en: "sprig" },
  { code: "leaf", type: "QUANTITY", fr: "feuille", en: "leaf" },
  { code: "handful", type: "QUANTITY", fr: "poignée", en: "handful" },
  { code: "sachet", type: "QUANTITY", fr: "sachet", en: "sachet" },
  { code: "can", type: "QUANTITY", fr: "boîte", en: "tin", aliases: ["conserve", "can"] },
] as const satisfies (Names & { code: string; type: UnitType })[];

// 1 `from` = `factor` `to`. A slice or a tin has no fixed size, so they aren't
// converted; a clove is one piece.
type UnitCode = (typeof UNITS)[number]["code"];
export const CONVERSIONS: { from: UnitCode; to: UnitCode; factor: number }[] = [
  { from: "kg", to: "g", factor: 1000 },
  { from: "l", to: "ml", factor: 1000 },
  { from: "dl", to: "ml", factor: 100 },
  { from: "cl", to: "ml", factor: 10 },
  { from: "tsp", to: "ml", factor: 5 },
  { from: "tbsp", to: "ml", factor: 15 },
  { from: "pinch", to: "ml", factor: 0.3 },
  { from: "clove", to: "piece", factor: 1 },
];

export const DEPARTMENTS = {
  produce: { fr: "Fruits et légumes", en: "Fruit and vegetables" },
  dairy: { fr: "Crèmerie", en: "Dairy", aliases: ["Produits laitiers", "Frais"] },
  meat: { fr: "Boucherie", en: "Meat", aliases: ["Viande"] },
  fish: { fr: "Poissonnerie", en: "Fish", aliases: ["Poisson"] },
  bakery: { fr: "Boulangerie", en: "Bakery" },
  grocery: { fr: "Épicerie", en: "Groceries", aliases: ["Épicerie salée", "Épicerie sucrée"] },
  spices: { fr: "Épices et condiments", en: "Spices and condiments", aliases: ["Épices", "Condiments"] },
  frozen: { fr: "Surgelés", en: "Frozen food" },
  drinks: { fr: "Boissons", en: "Drinks" },
} satisfies Record<string, Names>;

export const MEAL_TYPES = [
  { code: "lunch", position: 20, fr: "Déjeuner", en: "Lunch" },
  { code: "dinner", position: 40, fr: "Dîner", en: "Dinner" },
];

export const USTENSILS: Names[] = [
  { fr: "Four", en: "Oven" },
  { fr: "Micro-ondes", en: "Microwave", aliases: ["Four à micro-ondes"] },
  { fr: "Mixeur plongeant", en: "Hand blender" },
  { fr: "Blender", en: "Blender" },
  { fr: "Robot de cuisine", en: "Food processor", aliases: ["Robot"] },
  { fr: "Robot pâtissier", en: "Stand mixer" },
  { fr: "Batteur électrique", en: "Electric whisk", aliases: ["Batteur"] },
  { fr: "Mijoteuse", en: "Slow cooker" },
  { fr: "Autocuiseur", en: "Pressure cooker", aliases: ["Cocotte-minute"] },
  { fr: "Robot cuiseur", en: "Multicooker", aliases: ["Cookeo", "Thermomix"] },
  { fr: "Cuiseur à riz", en: "Rice cooker" },
  { fr: "Cuit-vapeur", en: "Steamer", aliases: ["Panier vapeur"] },
  { fr: "Friteuse à air", en: "Air fryer", aliases: ["Airfryer"] },
  { fr: "Friteuse", en: "Deep fryer" },
  { fr: "Grille-pain", en: "Toaster" },
  { fr: "Gaufrier", en: "Waffle iron" },
  { fr: "Appareil à raclette", en: "Raclette grill" },
  { fr: "Plancha", en: "Griddle" },
  { fr: "Barbecue", en: "Barbecue" },
  { fr: "Sorbetière", en: "Ice cream maker" },
  { fr: "Machine à pain", en: "Bread maker" },
  { fr: "Bouilloire", en: "Kettle" },
  { fr: "Casserole", en: "Saucepan" },
  { fr: "Grande marmite", en: "Large pot", aliases: ["Marmite", "Faitout"] },
  { fr: "Cocotte", en: "Casserole dish" },
  { fr: "Poêle", en: "Frying pan" },
  { fr: "Sauteuse", en: "Sauté pan" },
  { fr: "Crêpière", en: "Pancake pan", aliases: ["Poêle à crêpes"] },
  { fr: "Wok", en: "Wok" },
  { fr: "Plat à gratin", en: "Gratin dish" },
  { fr: "Plaque de cuisson", en: "Baking tray", aliases: ["Plaque à pâtisserie"] },
  { fr: "Moule à gâteau", en: "Cake tin" },
  { fr: "Moule à cake", en: "Loaf tin" },
  { fr: "Moule à tarte", en: "Tart tin" },
  { fr: "Moule à muffins", en: "Muffin tin" },
  { fr: "Ramequin", en: "Ramekin" },
  { fr: "Balance de cuisine", en: "Kitchen scales", aliases: ["Balance"] },
  { fr: "Verre doseur", en: "Measuring jug" },
  { fr: "Thermomètre de cuisine", en: "Kitchen thermometer" },
  { fr: "Saladier", en: "Mixing bowl" },
  { fr: "Fouet", en: "Whisk" },
  { fr: "Spatule", en: "Spatula", aliases: ["Maryse"] },
  { fr: "Rouleau à pâtisserie", en: "Rolling pin" },
  { fr: "Planche à découper", en: "Chopping board" },
  { fr: "Couteau de chef", en: "Chef's knife", aliases: ["Couteau"] },
  { fr: "Économe", en: "Vegetable peeler", aliases: ["Épluche-légumes"] },
  { fr: "Râpe", en: "Grater" },
  { fr: "Zesteur", en: "Zester", aliases: ["Microplane"] },
  { fr: "Mandoline", en: "Mandoline" },
  { fr: "Presse-ail", en: "Garlic press" },
  { fr: "Presse-agrumes", en: "Citrus squeezer" },
  { fr: "Presse-purée", en: "Potato masher" },
  { fr: "Passoire", en: "Colander" },
  { fr: "Tamis", en: "Sieve" },
  { fr: "Mortier et pilon", en: "Pestle and mortar", aliases: ["Mortier"] },
  { fr: "Poche à douille", en: "Piping bag" },
];

export const TAGS: (Names & { tags: Names[] })[] = [
  {
    fr: "Type de plat", en: "Type of dish",
    tags: [
      { fr: "Entrée", en: "Starter" }, { fr: "Plat principal", en: "Main course", aliases: ["Plat"] },
      { fr: "Accompagnement", en: "Side dish" }, { fr: "Dessert", en: "Dessert" },
      { fr: "Petit-déjeuner", en: "Breakfast" }, { fr: "Goûter", en: "Snack" }, { fr: "Apéritif", en: "Nibbles", aliases: ["Apéro"] },
      { fr: "Soupe", en: "Soup" }, { fr: "Salade", en: "Salad" }, { fr: "Sandwich", en: "Sandwich" },
      { fr: "Sauce", en: "Sauce" }, { fr: "Pain et pâte", en: "Bread and dough" }, { fr: "Boisson", en: "Drink" },
    ],
  },
  {
    fr: "Cuisine du monde", en: "World cuisine", aliases: ["Cuisine", "Origine"],
    tags: [
      { fr: "Française", en: "French" }, { fr: "Italienne", en: "Italian" }, { fr: "Espagnole", en: "Spanish" },
      { fr: "Grecque", en: "Greek" }, { fr: "Britannique", en: "British" }, { fr: "Américaine", en: "American" },
      { fr: "Mexicaine", en: "Mexican" }, { fr: "Marocaine", en: "Moroccan" }, { fr: "Libanaise", en: "Lebanese" },
      { fr: "Indienne", en: "Indian" }, { fr: "Chinoise", en: "Chinese" }, { fr: "Japonaise", en: "Japanese" },
      { fr: "Thaïlandaise", en: "Thai" }, { fr: "Vietnamienne", en: "Vietnamese" }, { fr: "Coréenne", en: "Korean" },
      { fr: "Antillaise", en: "Caribbean" }, { fr: "Africaine", en: "African" },
    ],
  },
  {
    fr: "Occasion", en: "Occasion",
    tags: [
      { fr: "Repas de semaine", en: "Weeknight" }, { fr: "Batch cooking", en: "Batch cooking" }, { fr: "En famille", en: "Family meal" },
      { fr: "Pour les enfants", en: "For children" }, { fr: "Entre amis", en: "With friends" }, { fr: "Repas de fête", en: "Special occasion" },
      { fr: "Noël", en: "Christmas" }, { fr: "Pique-nique", en: "Picnic" }, { fr: "Brunch", en: "Brunch" }, { fr: "Soirée en amoureux", en: "Date night" },
    ],
  },
  {
    fr: "Envie", en: "Mood",
    tags: [
      { fr: "Réconfortant", en: "Comfort food" }, { fr: "Léger", en: "Light" }, { fr: "Frais", en: "Fresh" }, { fr: "Épicé", en: "Spicy" },
      { fr: "Gourmand", en: "Indulgent" }, { fr: "Petit budget", en: "Low budget", aliases: ["Économique"] }, { fr: "Anti-gaspi", en: "Zero waste" },
      { fr: "Se congèle bien", en: "Freezes well" },
    ],
  },
  {
    fr: "Cuisson", en: "Cooking method",
    tags: [
      { fr: "Au four", en: "Baked" }, { fr: "À la poêle", en: "Pan-fried" }, { fr: "Mijoté", en: "Slow-cooked" }, { fr: "À la vapeur", en: "Steamed" },
      { fr: "Grillé", en: "Grilled" }, { fr: "Frit", en: "Fried" }, { fr: "Sans cuisson", en: "No-cook" }, { fr: "Tout-en-un", en: "One-pot", aliases: ["One pot"] },
    ],
  },
];

type Place = { fr: string; en: string };
const FRANCE = { fr: "France", en: "France" }, ITALY = { fr: "Italie", en: "Italy" }, SPAIN = { fr: "Espagne", en: "Spain" };
const PORTUGAL = { fr: "Portugal", en: "Portugal" }, GERMANY = { fr: "Allemagne", en: "Germany" }, NEW_ZEALAND = { fr: "Nouvelle-Zélande", en: "New Zealand" };
const ARGENTINA = { fr: "Argentine", en: "Argentina" }, BELGIUM = { fr: "Belgique", en: "Belgium" }, IRELAND = { fr: "Irlande", en: "Ireland" };
const SCOTLAND = { fr: "Écosse", en: "Scotland" }, JAPAN = { fr: "Japon", en: "Japan" }, CHINA = { fr: "Chine", en: "China" };
const same = (name: string): Place => ({ fr: name, en: name });
const BURGUNDY = { fr: "Bourgogne", en: "Burgundy" }, LOIRE = same("Loire"), RHONE = { fr: "Rhône", en: "Rhône" }, TUSCANY = { fr: "Toscane", en: "Tuscany" };
const VENETO = { fr: "Vénétie", en: "Veneto" }, PIEDMONT = { fr: "Piémont", en: "Piedmont" }, BRITTANY = { fr: "Bretagne", en: "Brittany" }, NORMANDY = { fr: "Normandie", en: "Normandy" };

type Drink = Names & { country?: Place; region?: Place };
/** A drink with the same name in both languages. */
const drink = (name: string, country?: Place, region?: Place): Drink => ({ ...same(name), country, region });

export const BEVERAGES: (Names & { code: string; drinks: Drink[] })[] = [
  {
    code: "wine", fr: "Vin", en: "Wine",
    drinks: [
      drink("Bordeaux", FRANCE, same("Bordeaux")), drink("Saint-Émilion", FRANCE, same("Bordeaux")), drink("Médoc", FRANCE, same("Bordeaux")),
      drink("Sauternes", FRANCE, same("Bordeaux")), { fr: "Bourgogne rouge", en: "Red Burgundy", country: FRANCE, region: BURGUNDY },
      drink("Chablis", FRANCE, BURGUNDY), drink("Meursault", FRANCE, BURGUNDY), drink("Beaujolais", FRANCE, same("Beaujolais")),
      drink("Côtes-du-Rhône", FRANCE, RHONE), drink("Châteauneuf-du-Pape", FRANCE, RHONE),
      drink("Sancerre", FRANCE, LOIRE), drink("Muscadet", FRANCE, LOIRE), drink("Chinon", FRANCE, LOIRE), drink("Vouvray", FRANCE, LOIRE),
      { fr: "Riesling d'Alsace", en: "Alsace Riesling", country: FRANCE, region: same("Alsace") },
      { fr: "Gewurztraminer", en: "Gewürztraminer", country: FRANCE, region: same("Alsace") },
      { fr: "Rosé de Provence", en: "Provence rosé", country: FRANCE, region: same("Provence") },
      drink("Champagne", FRANCE, same("Champagne")), { fr: "Crémant d'Alsace", en: "Crémant d'Alsace", country: FRANCE, region: same("Alsace") },
      drink("Corbières", FRANCE, same("Languedoc")), drink("Cahors", FRANCE, { fr: "Sud-Ouest", en: "South West" }),
      drink("Chianti", ITALY, TUSCANY), drink("Barolo", ITALY, PIEDMONT), drink("Valpolicella", ITALY, VENETO),
      drink("Prosecco", ITALY, VENETO), drink("Pinot grigio", ITALY, VENETO), drink("Lambrusco", ITALY, { fr: "Émilie-Romagne", en: "Emilia-Romagna" }),
      drink("Rioja", SPAIN, same("La Rioja")), drink("Cava", SPAIN, { fr: "Catalogne", en: "Catalonia" }), drink("Albariño", SPAIN, { fr: "Galice", en: "Galicia" }),
      drink("Vinho verde", PORTUGAL, same("Minho")), drink("Porto", PORTUGAL, same("Douro")),
      { fr: "Riesling allemand", en: "German Riesling", country: GERMANY, region: { fr: "Moselle", en: "Mosel" } },
      { fr: "Sauvignon blanc de Nouvelle-Zélande", en: "New Zealand Sauvignon Blanc", country: NEW_ZEALAND, region: same("Marlborough") },
      { fr: "Malbec d'Argentine", en: "Argentinian Malbec", country: ARGENTINA, region: same("Mendoza") },
    ],
  },
  {
    code: "beer", fr: "Bière", en: "Beer",
    drinks: [
      { fr: "Bière blonde", en: "Lager" }, { fr: "Bière blanche", en: "Wheat beer" }, { fr: "Bière ambrée", en: "Amber ale" }, { fr: "Bière brune", en: "Dark beer" },
      drink("IPA"), drink("Stout", IRELAND), { fr: "Bière trappiste", en: "Trappist beer", country: BELGIUM }, { fr: "Bière sans alcool", en: "Alcohol-free beer" },
    ],
  },
  {
    code: "cider", fr: "Cidre", en: "Cider",
    drinks: [
      { fr: "Cidre brut", en: "Dry cider", country: FRANCE, region: BRITTANY }, { fr: "Cidre doux", en: "Sweet cider", country: FRANCE, region: NORMANDY },
      { fr: "Poiré", en: "Perry", country: FRANCE, region: NORMANDY },
    ],
  },
  {
    code: "spirit", fr: "Spiritueux", en: "Spirits", aliases: ["Alcools forts", "Alcool fort"],
    drinks: [
      { fr: "Rhum", en: "Rum" }, drink("Cognac", FRANCE, same("Cognac")), drink("Armagnac", FRANCE, { fr: "Gascogne", en: "Gascony" }), drink("Calvados", FRANCE, NORMANDY),
      { fr: "Whisky écossais", en: "Scotch whisky", country: SCOTLAND }, drink("Gin"), drink("Vodka"), drink("Limoncello", ITALY), { fr: "Saké", en: "Sake", country: JAPAN },
    ],
  },
  {
    code: "cocktail", fr: "Cocktail", en: "Cocktail",
    drinks: [
      drink("Mojito"), drink("Spritz", ITALY), drink("Margarita"), drink("Gin tonic"), drink("Kir", FRANCE, BURGUNDY), drink("Sangria", SPAIN),
      { fr: "Mojito sans alcool", en: "Virgin mojito" },
    ],
  },
  {
    code: "tea", fr: "Thé et infusion", en: "Tea", aliases: ["Thé", "Infusion"],
    drinks: [
      { fr: "Thé noir", en: "Black tea" }, { fr: "Thé vert", en: "Green tea" }, { fr: "Thé à la menthe", en: "Mint tea" }, { fr: "Thé au jasmin", en: "Jasmine tea", country: CHINA },
      { fr: "Thé glacé", en: "Iced tea" }, drink("Earl Grey"), drink("Rooibos"), { fr: "Camomille", en: "Camomile tea" }, { fr: "Verveine", en: "Verbena tea" },
    ],
  },
  { code: "coffee", fr: "Café", en: "Coffee", drinks: [drink("Espresso", ITALY), drink("Cappuccino", ITALY), { fr: "Café filtre", en: "Filter coffee" }, { fr: "Café glacé", en: "Iced coffee" }] },
  {
    code: "juice", fr: "Jus", en: "Juice", aliases: ["Jus de fruits"],
    drinks: [
      { fr: "Jus d'orange", en: "Orange juice" }, { fr: "Jus de pomme", en: "Apple juice" }, { fr: "Jus de raisin", en: "Grape juice" }, { fr: "Jus de tomate", en: "Tomato juice" },
      { fr: "Citronnade", en: "Lemonade", aliases: ["Citronnade maison"] }, { fr: "Lassi à la mangue", en: "Mango lassi" }, drink("Smoothie"),
    ],
  },
  {
    code: "soft-drink", fr: "Soda", en: "Soft drink", aliases: ["Boisson gazeuse"],
    drinks: [drink("Cola"), { fr: "Limonade", en: "Clear lemonade" }, { fr: "Tonic", en: "Tonic water" }, { fr: "Bière de gingembre", en: "Ginger beer" }, drink("Kombucha")],
  },
  { code: "water", fr: "Eau", en: "Water", drinks: [{ fr: "Eau plate", en: "Still water" }, { fr: "Eau pétillante", en: "Sparkling water", aliases: ["Eau gazeuse"] }] },
];
