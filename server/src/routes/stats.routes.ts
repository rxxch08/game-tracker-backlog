import { Router } from "express";
import * as statsController from "../controllers/stats.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const statsRouter = Router();

statsRouter.use(requireAuth);

statsRouter.get("/", asyncHandler(statsController.stats));
statsRouter.get("/clear-date", asyncHandler(statsController.clearDate));
statsRouter.get("/wrapped", asyncHandler(statsController.wrapped));
