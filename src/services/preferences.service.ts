import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { UpdatePreferencesInput } from "../validators/me.schema.js";

const preferencesSelect = {
  diets: true,
  allergies: true,
  unsuitableRecipes: true,
  defaultPortions: true,
  defaultHouseholdId: true,
  dislikedIngredients: {
    select: { ingredient: { select: { id: true, image: true, translations: { select: { name: true, languageId: true } } } } },
    orderBy: { ingredientId: "asc" },
  },
} satisfies Prisma.UserSelect;

export class PreferencesService {
  constructor(private prisma: PrismaClient) {}

  async get(userId: string) {
    const { dislikedIngredients, ...preferences } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: preferencesSelect,
    });
    return { result: { ...preferences, dislikedIngredients: dislikedIngredients.map((item) => item.ingredient) } };
  }

  async update(userId: string, { dislikedIngredientIds, defaultHouseholdId, ...data }: UpdatePreferencesInput) {
    if (defaultHouseholdId) {
      const membership = await this.prisma.householdMember.findUnique({
        where: { householdId_userId: { householdId: defaultHouseholdId, userId } },
      });
      if (!membership) {
        throw new AppError(ErrorCodes.HOUSEHOLD_NOT_FOUND);
      }
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...data,
        defaultHousehold: defaultHouseholdId === undefined ? undefined
          : defaultHouseholdId === null ? { disconnect: true }
          : { connect: { id: defaultHouseholdId } },
        dislikedIngredients: dislikedIngredientIds
          ? { deleteMany: {}, create: dislikedIngredientIds.map((ingredientId) => ({ ingredientId })) }
          : undefined,
      },
    });
    return this.get(userId);
  }
}
