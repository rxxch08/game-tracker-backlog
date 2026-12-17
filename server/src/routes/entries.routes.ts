import { Router } from "express";
import * as entriesController from "../controllers/entries.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const entriesRouter = Router();

entriesRouter.use(requireAuth);

entriesRouter.get("/", asyncHandler(entriesController.list));
entriesRouter.post("/", asyncHandler(entriesController.create));
entriesRouter.get("/:id", asyncHandler(entriesController.getById));
entriesRouter.patch("/:id", asyncHandler(entriesController.update));
entriesRouter.delete("/:id", asyncHandler(entriesController.remove));