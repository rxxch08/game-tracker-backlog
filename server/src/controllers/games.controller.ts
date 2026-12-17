import type { Request, Response } from "express";
import { searchGamesQuerySchema } from "../schemas/games.schemas.js";
import * as gamesService from "../services/games.service.js";

export const search = async (req: Request, res: Response) => {
  const { q, page } = searchGamesQuerySchema.parse(req.query);
  // requireAuth guarantees req.user is set
  res.json(await gamesService.searchGames(req.user!.id, q, page));
};