import { Router } from "express";
import * as usersController from "../controllers/users.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const usersRouter = Router();

// Declared before requireAuth so public profiles can be read without a token
usersRouter.get("/:username", asyncHandler(usersController.getByUsername));

usersRouter.use(requireAuth);

usersRouter.patch("/me", asyncHandler(usersController.updateMe));
