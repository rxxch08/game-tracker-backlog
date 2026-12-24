import type { Request, Response } from "express";
import { updateUserSchema } from "../schemas/users.schemas.js";
import * as usersService from "../services/users.service.js";

export const updateMe = async (req: Request, res: Response) => {
  const { weeklyHours } = updateUserSchema.parse(req.body);
  // requireAuth guarantees req.user is set
  const user = await usersService.updateWeeklyHours(req.user!.id, weeklyHours);
  res.json({ user });
};
