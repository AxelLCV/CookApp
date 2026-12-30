type Conversion = { baseId: number; targetId: number; factor: number };

// How many `toId` there are in one `fromId`, going through as many conversions
// as needed (shortest route first), or null if the units aren't linked.
export function findFactor(conversions: Conversion[], fromId: number, toId: number): number | null {
  const factors = new Map([[fromId, 1]]);
  const queue = [fromId];

  for (const unitId of queue) {
    const factor = factors.get(unitId)!;
    if (unitId === toId) {
      return factor;
    }
    for (const conversion of conversions) {
      const [nextId, nextFactor] =
        conversion.baseId === unitId ? [conversion.targetId, factor * conversion.factor]
        : conversion.targetId === unitId ? [conversion.baseId, factor / conversion.factor]
        : [null, 0];
      if (nextId !== null && !factors.has(nextId)) {
        factors.set(nextId, nextFactor);
        queue.push(nextId);
      }
    }
  }
  return null;
}

export type UnitInfo = { id: number; type: "WEIGHT" | "VOLUME" | "QUANTITY"; code: string | null };
export type Measures = { units: UnitInfo[]; conversions: Conversion[] };
type Measurable = { density: number | null; averageWeight: number | null };

// How many grams of this ingredient one unit holds, or null if unknown: volumes
// need its density, and pieces its average weight.
export function gramsPerUnit({ units, conversions }: Measures, unitId: number, ingredient: Measurable): number | null {
  const type = units.find((unit) => unit.id === unitId)?.type;
  if (!type) return null;
  const [code, weight] = {
    WEIGHT: ["g", 1] as const,
    VOLUME: ["ml", ingredient.density] as const,
    QUANTITY: ["piece", ingredient.averageWeight] as const,
  }[type];
  const reference = units.find((unit) => unit.code === code);
  const factor = reference ? findFactor(conversions, unitId, reference.id) : null;
  return factor === null || !weight ? null : factor * weight;
}

// Like findFactor, but also between weight, volume and pieces of an ingredient.
export function findIngredientFactor(measures: Measures, fromId: number, toId: number, ingredient: Measurable): number | null {
  const direct = findFactor(measures.conversions, fromId, toId);
  if (direct !== null) return direct;
  const from = gramsPerUnit(measures, fromId, ingredient);
  const to = gramsPerUnit(measures, toId, ingredient);
  return from === null || to === null ? null : from / to;
}
