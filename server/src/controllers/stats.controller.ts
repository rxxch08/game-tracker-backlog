import type { Request, Response } from "express";
import * as statsService from "../services/stats.service.js";

export const clearDate = async (req: Request, res: Response) => {
  // requireAuth guarantees req.user is set
  res.json(await statsService.getClearDate(req.user!.id));
};

export const stats = async (req: Request, res: Response) => {
  res.json(await statsService.getStats(req.user!.id));
};
