import { findIngredientFactor, Measures } from "./conversions.js";

type Measurable = { density: number | null; averageWeight: number | null };
export type Amount = { unitId: number; quantity: number };

// Quantities of one ingredient. Those that convert into each other are added
// up; the others stay apart, e.g. "2 pieces" when the weight of one is unknown.
export class IngredientAmounts {
  readonly amounts: Amount[] = [];

  constructor(private ingredient: Measurable, private measures: Measures) {}

  add({ unitId, quantity }: Amount): void {
    for (const amount of this.amounts) {
      const factor = this.factor(unitId, amount.unitId);
      if (factor !== null) {
        amount.quantity += quantity * factor;
        return;
      }
    }
    this.amounts.push({ unitId, quantity });
  }

  // Returns false if this unit can't be compared with any of the amounts.
  subtract({ unitId, quantity }: Amount): boolean {
    let isComparable = false;
    let left = quantity;
    for (const amount of this.amounts) {
      const factor = this.factor(unitId, amount.unitId);
      if (factor === null) continue;
      isComparable = true;
      const taken = Math.min(amount.quantity, left * factor);
      amount.quantity -= taken;
      left -= taken / factor;
    }
    return isComparable;
  }

  // The total in this unit, or null if nothing converts to it.
  totalIn(unitId: number): number | null {
    const converted = this.amounts.flatMap((amount) => {
      const factor = this.factor(amount.unitId, unitId);
      return factor === null ? [] : [amount.quantity * factor];
    });
    return converted.length === 0 ? null : converted.reduce((sum, quantity) => sum + quantity, 0);
  }

  convertTo(unitId: number): void {
    for (const amount of this.amounts) {
      const factor = this.factor(amount.unitId, unitId);
      if (factor === null) continue;
      amount.unitId = unitId;
      amount.quantity *= factor;
    }
  }

  private factor(fromId: number, toId: number): number | null {
    return findIngredientFactor(this.measures, fromId, toId, this.ingredient);
  }
}
