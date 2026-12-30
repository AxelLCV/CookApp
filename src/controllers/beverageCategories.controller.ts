import { prisma } from "../config/prisma.js";
import { BeverageCategory, Prisma } from "../generated/prisma/client.js";
import { GenericRepository } from "../repositories/generic.repository.js";
import { BeverageCategoriesService } from "../services/beverageCategories.service.js";
import { createCrudController } from "./crud.controller.factory.js";

const beverageCategoriesService = new BeverageCategoriesService(
  new GenericRepository<
    BeverageCategory,
    Prisma.BeverageCategoryCreateInput | Prisma.BeverageCategoryUncheckedCreateInput,
    Prisma.BeverageCategoryUpdateInput | Prisma.BeverageCategoryUncheckedUpdateInput,
    Prisma.BeverageCategoryWhereUniqueInput,
    Prisma.BeverageCategoryFindManyArgs
  >(prisma.beverageCategory),
  prisma
);

export const beverageCategoriesController = createCrudController(beverageCategoriesService);
