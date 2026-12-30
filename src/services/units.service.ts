import { PrismaClient, Unit, Prisma } from "../generated/prisma/client.js";
import { IGenericRepository } from "../interfaces/generic.repository.interface.js";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { CreateInput, UpdateInput, GetManyInput, DeleteInput, AddConversionInput } from "../validators/units.schema.js";
import { findFactor, findIngredientFactor } from "../utils/conversions.js";
import { assertFound, assertNameIsFree, listNamedItems } from "./crud.service.helpers.js";

type UnitRepo = IGenericRepository<
  Unit,
  Prisma.UnitCreateInput | Prisma.UnitUncheckedCreateInput,
  Prisma.UnitUpdateInput | Prisma.UnitUncheckedUpdateInput,
  Prisma.UnitWhereUniqueInput,
  Prisma.UnitFindManyArgs
>;

const details = {
  id: true,
  type: true,
  code: true,
  translations: { select: { name: true, languageId: true } },
} satisfies Prisma.UnitSelect;

export class UnitsService {
  // `prisma` is used directly for the conversions table, which the generic
  // CRUD repo (built for the Unit model itself) doesn't cover.
  constructor(private repo: UnitRepo, private prisma: PrismaClient) {}

  async create(data: CreateInput, languageId: number) {
    await assertNameIsFree(this.prisma.unitTranslation, "unitId", { name: data.name, languageId });
    const result = await this.repo.create({
      type: data.type,
      code: data.code,
      translations: {
        create: {
          name: data.name,
          languageId: languageId
        }
      }
    });
    return { result };
  }

  async update(id: number, data: UpdateInput, languageId: number) {
    if (data.name !== undefined) {
      await assertNameIsFree(this.prisma.unitTranslation, "unitId", { name: data.name, languageId, exceptId: id });
    }
    if (data.type !== undefined) {
      await this.assertTypeCanChange(id, data.type);
    }
    const result = await this.repo.update(
      { id },
      {
        type: data.type,
        code: data.code,
        translations: data.name !== undefined ? {
          upsert: {
            where: { unitId_languageId: { unitId: id, languageId } },
            create: { name: data.name, languageId },
            update: { name: data.name },
          }
        } : undefined,
      }
    );
    return { result };
  }

  async getMany(query: GetManyInput, languageOrder: number[]) {
    const items = await this.prisma.unit.findMany({ select: details });
    return listNamedItems(items, query, languageOrder);
  }

  async get(id: number) {
    const result = assertFound(await this.prisma.unit.findUnique({ where: { id }, select: details }));
    return { result };
  }

  async delete(data: DeleteInput) {
    const result = await this.repo.delete({
      id: data.id
    });
    return { result };
  }

  // Each pair of units has one conversion, whichever way round it is entered:
  // a new value replaces the old one. It must agree with what the other
  // conversions already imply, e.g. 1 l = 100 cl and 1 cl = 10 ml.
  async addConversion(unitId: number, data: AddConversionInput) {
    const { targetUnitId, factor } = data;
    if (unitId === targetUnitId) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: "A unit can't be converted to itself" });
    }

    const base = assertFound(await this.prisma.unit.findUnique({ where: { id: unitId } }));
    const target = assertFound(await this.prisma.unit.findUnique({ where: { id: targetUnitId } }));
    if (base.type !== target.type) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, { message: "Both units must have the same type" });
    }

    const ids = [unitId, targetUnitId];
    const others = (await this.prisma.conversionUnit.findMany())
      .filter((conversion) => !(ids.includes(conversion.baseId) && ids.includes(conversion.targetId)));
    const expected = findFactor(others, unitId, targetUnitId);
    if (expected !== null && Math.abs(factor / expected - 1) > 0.001) {
      throw new AppError(ErrorCodes.CONVERSION_CONFLICT, { expectedFactor: expected });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.conversionUnit.deleteMany({ where: { baseId: targetUnitId, targetId: unitId } });
      return tx.conversionUnit.upsert({
        where: { baseId_targetId: { baseId: unitId, targetId: targetUnitId } },
        create: { baseId: unitId, targetId: targetUnitId, factor },
        update: { factor },
      });
    });
    return { result };
  }

  async getConversions(unitId: number) {
    const data = await this.prisma.conversionUnit.findMany({ where: { baseId: unitId } });
    return { data };
  }

  async removeConversion(unitId: number, targetUnitId: number) {
    await this.prisma.conversionUnit.delete({
      where: { baseId_targetId: { baseId: unitId, targetId: targetUnitId } },
    });
  }

  // Follows conversions in either direction and through other units, so admins
  // only have to link each unit to one other unit of the same type. Between
  // types (weight, volume, pieces), the ingredient's density or average weight
  // is used.
  async convert(fromUnitId: number, toUnitId: number, quantity: number, ingredientId?: number) {
    const conversions = await this.prisma.conversionUnit.findMany();
    const direct = findFactor(conversions, fromUnitId, toUnitId);
    if (direct !== null) {
      return { result: quantity * direct };
    }
    if (ingredientId === undefined) {
      throw new AppError(ErrorCodes.CONVERSION_NOT_FOUND);
    }

    const ingredient = assertFound(await this.prisma.ingredient.findUnique({ where: { id: ingredientId } }));
    const units = await this.prisma.unit.findMany({ select: { id: true, type: true, code: true } });
    const factor = findIngredientFactor({ units, conversions }, fromUnitId, toUnitId, ingredient);
    if (factor === null) {
      throw new AppError(ErrorCodes.CONVERSION_NOT_FOUND);
    }
    return { result: quantity * factor };
  }

  private async assertTypeCanChange(id: number, type: Unit["type"]) {
    const unit = assertFound(await this.prisma.unit.findUnique({
      where: { id },
      include: { _count: { select: { conversionsFrom: true, conversionsTo: true } } },
    }));
    if (unit.type !== type && unit._count.conversionsFrom + unit._count.conversionsTo > 0) {
      throw new AppError(ErrorCodes.RESOURCE_IN_USE, { message: "Remove this unit's conversions before changing its type" });
    }
  }
}
