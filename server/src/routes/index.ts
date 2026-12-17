import { Router } from "express";
import { authRouter } from "./auth.routes.js";
import { entriesRouter } from "./entries.routes.js";
import { gamesRouter } from "./games.routes.js";
import { healthRouter } from "./health.routes.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/games", gamesRouter);
apiRouter.use("/entries", entriesRouter);

// Next steps:
// apiRouter.use("/users", usersRouter);     // step 5