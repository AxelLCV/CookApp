import { prisma } from "../config/prisma.js";
import { Region, Prisma } from "../generated/prisma/client.js";
import { GenericRepository } from "../repositories/generic.repository.js";
import { RegionsService } from "../services/regions.service.js";
import { createCrudController } from "./crud.controller.factory.js";

const regionsService = new RegionsService(
  new GenericRepository<
    Region,
    Prisma.RegionCreateInput | Prisma.RegionUncheckedCreateInput,
    Prisma.RegionUpdateInput | Prisma.RegionUncheckedUpdateInput,
    Prisma.RegionWhereUniqueInput,
    Prisma.RegionFindManyArgs
  >(prisma.region),
  prisma
);

export const regionsController = createCrudController(regionsService);
