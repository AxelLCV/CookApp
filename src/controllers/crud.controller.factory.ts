import { Request, Response, NextFunction } from "express";
import type { OtherNames } from "../validators/common.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";

interface CrudService<TCreateInput, TGetManyInput, TDeleteInput, TUpdateInput> {
  create(data: TCreateInput, languageId: number): Promise<unknown>;
  getMany(query: TGetManyInput, languageOrder: number[]): Promise<unknown>;
  get(id: number): Promise<unknown>;
  update(id: number, data: TUpdateInput, languageId: number): Promise<unknown>;
  delete(data: TDeleteInput): Promise<unknown>;
}

export function createCrudController<TCreateInput, TGetManyInput, TDeleteInput, TUpdateInput = TCreateInput>(
  service: CrudService<TCreateInput, TGetManyInput, TDeleteInput, TUpdateInput>
) {
  type Body<T> = T & { otherNames?: OtherNames };

  // Each language is saved like a change made by someone who uses it.
  const saveOtherNames = async (id: number, otherNames: OtherNames, languageId: number) => {
    for (const other of otherNames ?? []) {
      if (other.languageId !== languageId) await service.update(id, { name: other.name } as TUpdateInput, other.languageId);
    }
  };

  return {
    create: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const { otherNames, ...input } = req.validated!.body as Body<TCreateInput>;
      const languageId = req.user?.languageId as number;
      const created = await service.create(input as TCreateInput, languageId) as { result: { id: number } };
      if (!otherNames?.length) return res.status(201).json(created);
      const { id } = created.result;
      try {
        await saveOtherNames(id, otherNames, languageId);
      } catch (error) {
        // Refused in one language: refused as a whole, so that it can be sent again.
        await service.delete({ id } as TDeleteInput);
        throw error;
      }
      return res.status(201).json(await service.get(id));
    }),

    getMany: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const input = req.validated!.query as TGetManyInput;
      const result = await service.getMany(input, req.user!.languageOrder);
      return res.status(200).json(result);
    }),

    get: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const { id } = req.validated!.params as { id: number };
      const result = await service.get(id);
      return res.status(200).json(result);
    }),

    update: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const { id } = req.validated!.params as { id: number };
      const { otherNames, ...input } = req.validated!.body as Body<TUpdateInput>;
      const languageId = req.user?.languageId as number;
      await saveOtherNames(id, otherNames, languageId);
      const result = await service.update(id, input as TUpdateInput, languageId);
      return res.status(200).json(otherNames?.length ? await service.get(id) : result);
    }),

    delete: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const input = req.validated!.params as TDeleteInput;
      await service.delete(input);
      return res.status(204).send();
    }),
  };
}
