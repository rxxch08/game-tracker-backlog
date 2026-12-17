import type { Request, Response } from "express";
import {
  createEntrySchema,
  idParamSchema,
  listEntriesQuerySchema,
  updateEntrySchema,
} from "../schemas/entries.schemas.js";
import * as entriesService from "../services/entries.service.js";

// requireAuth guarantees req.user is set on every route below

export const list = async (req: Request, res: Response) => {
  const filters = listEntriesQuerySchema.parse(req.query);
  res.json(await entriesService.listEntries(req.user!.id, filters));
};

export const create = async (req: Request, res: Response) => {
  const input = createEntrySchema.parse(req.body);
  const entry = await entriesService.createEntry(req.user!.id, input);
  res.status(201).json({ entry });
};

export const getById = async (req: Request, res: Response) => {
  const { id } = idParamSchema.parse(req.params);
  res.json({ entry: await entriesService.getEntry(req.user!.id, id) });
};

export const update = async (req: Request, res: Response) => {
  const { id } = idParamSchema.parse(req.params);
  const input = updateEntrySchema.parse(req.body);
  res.json({ entry: await entriesService.updateEntry(req.user!.id, id, input) });
};

export const remove = async (req: Request, res: Response) => {
  const { id } = idParamSchema.parse(req.params);
  await entriesService.deleteEntry(req.user!.id, id);
  res.status(204).end();
};