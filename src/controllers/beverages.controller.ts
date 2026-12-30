import { prisma } from "../config/prisma.js";
import { Beverage, Prisma } from "../generated/prisma/client.js";
import { GenericRepository } from "../repositories/generic.repository.js";
import { BeveragesService } from "../services/beverages.service.js";
import { createCrudController } from "./crud.controller.factory.js";

const beveragesService = new BeveragesService(
  new GenericRepository<
    Beverage,
    Prisma.BeverageCreateInput | Prisma.BeverageUncheckedCreateInput,
    Prisma.BeverageUpdateInput | Prisma.BeverageUncheckedUpdateInput,
    Prisma.BeverageWhereUniqueInput,
    Prisma.BeverageFindManyArgs
  >(prisma.beverage),
  prisma
);

export const beveragesController = createCrudController(beveragesService);
