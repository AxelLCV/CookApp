/**
 * How many portions are really made when this many are wanted: half a pie can't
 * be baked, so a recipe that isn't divisible is made once, twice...
 */
export function portionsMade({ part, isDivisible }: { part: number; isDivisible: boolean }, wanted: number): number {
  if (isDivisible || part <= 0) return wanted;
  // Just under, so that 8.000001 portions of 8 is still one pie.
  return Math.max(1, Math.ceil(wanted / part - 1e-6)) * part;
}

/**
 * How much of an inserted recipe goes into `made` portions of its parent:
 * what its author said for the usual portions, or else as many portions.
 */
export const portionsInserted = (parentPart: number, made: number, inserted: number | null): number =>
  inserted === null || parentPart <= 0 ? made : (inserted * made) / parentPart;
