import type { Request, Response } from "express";
import { wrappedQuerySchema } from "../schemas/stats.schemas.js";
import * as statsService from "../services/stats.service.js";

export const clearDate = async (req: Request, res: Response) => {
  // requireAuth guarantees req.user is set
  res.json(await statsService.getClearDate(req.user!.id));
};

export const stats = async (req: Request, res: Response) => {
  res.json(await statsService.getStats(req.user!.id));
};

export const wrapped = async (req: Request, res: Response) => {
  const { year } = wrappedQuerySchema.parse(req.query);
  res.json(await statsService.getWrapped(req.user!.id, year));
};
