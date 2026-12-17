import { z } from "zod";

export const searchGamesQuerySchema = z.object({
  q: z.string().trim().min(2, "Search must be at least 2 characters").max(100),
  page: z.coerce.number().int().min(1).max(100).default(1),
});