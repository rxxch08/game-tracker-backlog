import type { Request, Response } from "express";
import { rouletteQuerySchema } from "../schemas/roulette.schemas.js";
import * as rouletteService from "../services/roulette.service.js";

export const suggest = async (req: Request, res: Response) => {
  const query = rouletteQuerySchema.parse(req.query);
  res.json(await rouletteService.suggestGame(req.user!.id, query));
};
