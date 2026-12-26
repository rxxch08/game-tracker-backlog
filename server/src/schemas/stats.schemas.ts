import { z } from "zod";

export const wrappedQuerySchema = z.object({
  year: z.coerce.number().int().min(1970).max(9999).optional(),
});

export type WrappedQuery = z.infer<typeof wrappedQuerySchema>;
