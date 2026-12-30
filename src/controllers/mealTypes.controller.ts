import { prisma } from "../config/prisma.js";
import { MealType, Prisma } from "../generated/prisma/client.js";
import { GenericRepository } from "../repositories/generic.repository.js";
import { MealTypesService } from "../services/mealTypes.service.js";
import { createCrudController } from "./crud.controller.factory.js";

const mealTypesService = new MealTypesService(
  new GenericRepository<
    MealType,
    Prisma.MealTypeCreateInput | Prisma.MealTypeUncheckedCreateInput,
    Prisma.MealTypeUpdateInput | Prisma.MealTypeUncheckedUpdateInput,
    Prisma.MealTypeWhereUniqueInput,
    Prisma.MealTypeFindManyArgs
  >(prisma.mealType),
  prisma
);

export const mealTypesController = createCrudController(mealTypesService);
