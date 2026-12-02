import { createNoteSchema, updateNoteSchema } from "@clinic/shared";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import {
  addNote,
  editNote,
  getTimeline,
  listNotes,
} from "../services/notes";

const idParamSchema = z.object({
  id: z.string().uuid("Invalid id"),
});

export const appointmentNotesRouter = Router();

appointmentNotesRouter.get("/:id/notes", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const notes = await listNotes(req.user!, id);
    res.json(notes);
  } catch (err) {
    next(err);
  }
});

appointmentNotesRouter.post("/:id/notes", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = createNoteSchema.parse(req.body);
    const note = await addNote(req.user!, id, input.body, new Date());
    res.status(201).json(note);
  } catch (err) {
    next(err);
  }
});

appointmentNotesRouter.get("/:id/timeline", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const timeline = await getTimeline(req.user!, id);
    res.json(timeline);
  } catch (err) {
    next(err);
  }
});

export const notesRouter = Router();
notesRouter.use(requireAuth);

notesRouter.patch("/:id", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = updateNoteSchema.parse(req.body);
    const note = await editNote(req.user!, id, input.body);
    res.json(note);
  } catch (err) {
    next(err);
  }
});
