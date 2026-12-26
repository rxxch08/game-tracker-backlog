import type { Request, Response } from "express";
import { updateUserSchema, usernameParamSchema } from "../schemas/users.schemas.js";
import * as usersService from "../services/users.service.js";

export const updateMe = async (req: Request, res: Response) => {
  const input = updateUserSchema.parse(req.body);
  // requireAuth guarantees req.user is set
  const user = await usersService.updateMe(req.user!.id, input);
  res.json({ user });
};

export const getByUsername = async (req: Request, res: Response) => {
  const username = usernameParamSchema.parse(req.params.username);
  res.json(await usersService.getPublicProfile(username));
};
