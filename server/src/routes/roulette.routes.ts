import { Router } from "express";
import * as rouletteController from "../controllers/roulette.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const rouletteRouter = Router();

rouletteRouter.use(requireAuth);

rouletteRouter.get("/", asyncHandler(rouletteController.suggest));
