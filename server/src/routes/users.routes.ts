import { Router } from "express";
import * as usersController from "../controllers/users.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const usersRouter = Router();

// Public routes are declared before requireAuth so they need no access token
usersRouter.get("/:username", asyncHandler(usersController.getByUsername));
usersRouter.get("/:username/followers", asyncHandler(usersController.followers));
usersRouter.get("/:username/following", asyncHandler(usersController.following));

usersRouter.use(requireAuth);

usersRouter.patch("/me", asyncHandler(usersController.updateMe));
usersRouter.get("/me/badges", asyncHandler(usersController.badges));
usersRouter.put("/:username/follow", asyncHandler(usersController.follow));
usersRouter.delete("/:username/follow", asyncHandler(usersController.unfollow));
