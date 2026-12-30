import { z } from "zod";
import { platformSchema } from "./entries.schemas.js";

export const rouletteQuerySchema = z.object({
  hours: z.coerce.number().gt(0).max(24),
  platform: platformSchema.optional(),
});

export type RouletteQuery = z.infer<typeof rouletteQuerySchema>;
