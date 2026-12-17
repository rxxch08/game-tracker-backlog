import { Router } from "express";
import * as gamesController from "../controllers/games.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const gamesRouter = Router();

// Authentication is required so that anonymous traffic cannot burn the RAWG quota
gamesRouter.use(requireAuth);

gamesRouter.get("/search", asyncHandler(gamesController.search));