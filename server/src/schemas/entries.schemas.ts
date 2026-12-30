import { z } from "zod";

export const ENTRY_STATUSES = ["backlog", "playing", "completed", "dropped"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

const statusSchema = z.enum(ENTRY_STATUSES);
export const platformSchema = z.string().trim().min(1).max(50);
// Calendar date without time, e.g. "2026-11-10"
const dateSchema = z.string().date();

export const idParamSchema = z.object({
  id: z.string().regex(/^\d{1,18}$/, "Invalid id"),
});

export const createEntrySchema = z.object({
  rawgId: z.number().int().positive().max(2_000_000_000),
  status: statusSchema.default("backlog"),
  platform: platformSchema.optional(),
});

// Every field is optional (PATCH), and nullable ones can be cleared by sending null
export const updateEntrySchema = z
  .object({
    status: statusSchema,
    rating: z.number().int().min(1).max(10).nullable(),
    hoursPlayed: z.number().min(0).max(99999.9),
    review: z.string().trim().max(5000).nullable(),
    platform: platformSchema.nullable(),
    startedAt: dateSchema.nullable(),
    completedAt: dateSchema.nullable(),
  })
  .partial()
  .strict()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "At least one field is required",
  )
  .refine(
    // ISO dates compare correctly as plain strings
    (value) => !(value.startedAt && value.completedAt) || value.completedAt >= value.startedAt,
    "completedAt cannot be before startedAt",
  );

export const SORT_FIELDS = ["added", "updated", "name", "rating", "hours"] as const;

export const listEntriesQuerySchema = z.object({
  status: statusSchema.optional(),
  platform: platformSchema.optional(),
  genre: z.string().trim().min(1).max(50).optional(),
  // Search by game name within the user's own list
  q: z.string().trim().max(100).optional(),
  sort: z.enum(SORT_FIELDS).default("added"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type CreateEntryInput = z.infer<typeof createEntrySchema>;
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;