import { Router } from "express";
import { authRouter } from "./auth.routes.js";
import { entriesRouter } from "./entries.routes.js";
import { gamesRouter } from "./games.routes.js";
import { healthRouter } from "./health.routes.js";
import { rouletteRouter } from "./roulette.routes.js";
import { statsRouter } from "./stats.routes.js";
import { usersRouter } from "./users.routes.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/games", gamesRouter);
apiRouter.use("/entries", entriesRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/stats", statsRouter);
apiRouter.use("/roulette", rouletteRouter);