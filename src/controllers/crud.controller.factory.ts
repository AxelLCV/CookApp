import { Request, Response, NextFunction } from "express";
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
  return {
    create: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const input = req.validated!.body as TCreateInput;
      const languageId = req.user?.languageId as number;
      const result = await service.create(input, languageId);
      return res.status(201).json(result);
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
      const input = req.validated!.body as TUpdateInput;
      const languageId = req.user?.languageId as number;
      const result = await service.update(id, input, languageId);
      return res.status(200).json(result);
    }),

    delete: asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
      const input = req.validated!.params as TDeleteInput;
      await service.delete(input);
      return res.status(204).send();
    }),
  };
}
