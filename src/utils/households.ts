import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { Prisma, PrismaClient } from "../generated/prisma/client.js";

export async function assertHouseholdMember(prisma: PrismaClient, householdId: string, userId: string): Promise<void> {
  const member = await prisma.householdMember.findUnique({ where: { householdId_userId: { householdId, userId } } });
  if (!member) {
    throw new AppError(ErrorCodes.FORBIDDEN);
  }
}

// Recipes whose utensils are all in this household's kitchen. As long as nobody
// has said what is in it, every recipe counts as possible.
export async function makeableInHousehold(prisma: PrismaClient, householdId: string): Promise<Prisma.RecipeWhereInput> {
  const owned = await prisma.householdUstensil.findMany({ where: { householdId }, select: { ustensilId: true } });
  if (owned.length === 0) return {};
  return { ustensils: { every: { ustensilId: { in: owned.map((item) => item.ustensilId) } } } };
}

// Makes changes that depend on what is already there wait for each other, when
// two members press the same button at the same time.
export async function lockHousehold(tx: Prisma.TransactionClient, householdId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM households WHERE id = ${householdId} FOR UPDATE`;
}
