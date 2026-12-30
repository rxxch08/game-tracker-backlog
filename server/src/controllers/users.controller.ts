import type { Request, Response } from "express";
import {
  followListQuerySchema,
  updateUserSchema,
  usernameParamSchema,
} from "../schemas/users.schemas.js";
import * as badgesService from "../services/badges.service.js";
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

export const follow = async (req: Request, res: Response) => {
  const username = usernameParamSchema.parse(req.params.username);
  await usersService.followUser(req.user!.id, username);
  res.status(204).end();
};

export const unfollow = async (req: Request, res: Response) => {
  const username = usernameParamSchema.parse(req.params.username);
  await usersService.unfollowUser(req.user!.id, username);
  res.status(204).end();
};

export const followers = async (req: Request, res: Response) => {
  const username = usernameParamSchema.parse(req.params.username);
  const listQuery = followListQuerySchema.parse(req.query);
  res.json(await usersService.listFollows(username, "followers", listQuery));
};

export const following = async (req: Request, res: Response) => {
  const username = usernameParamSchema.parse(req.params.username);
  const listQuery = followListQuerySchema.parse(req.query);
  res.json(await usersService.listFollows(username, "following", listQuery));
};

export const badges = async (req: Request, res: Response) => {
  res.json(await badgesService.listBadges(req.user!.id));
};
