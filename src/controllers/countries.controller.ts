import { prisma } from "../config/prisma.js";
import { Country, Prisma } from "../generated/prisma/client.js";
import { GenericRepository } from "../repositories/generic.repository.js";
import { CountriesService } from "../services/countries.service.js";
import { createCrudController } from "./crud.controller.factory.js";

const countriesService = new CountriesService(
  new GenericRepository<
    Country,
    Prisma.CountryCreateInput | Prisma.CountryUncheckedCreateInput,
    Prisma.CountryUpdateInput | Prisma.CountryUncheckedUpdateInput,
    Prisma.CountryWhereUniqueInput,
    Prisma.CountryFindManyArgs
  >(prisma.country),
  prisma
);

export const countriesController = createCrudController(countriesService);
