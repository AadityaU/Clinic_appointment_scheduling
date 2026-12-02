import {
  bulkCreateSlotsSchema,
  createSlotSchema,
  reassignAppointmentSchema,
  requestSlotSchema,
  scheduleExportQuerySchema,
  scheduleQuerySchema,
  updateSlotSchema,
} from "@clinic/shared";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { bulkCreateSlots, exportScheduleCsv } from "../services/bulkSlots";
import {
  archiveSlot,
  createSlot,
  editSlot,
  getSchedule,
  listProviders,
  reassignAppointment,
  requestSlot,
  restoreSlot,
  searchPatients,
} from "../services/slots";

const idParamSchema = z.object({
  id: z.string().uuid("Invalid id"),
});

const patientQuerySchema = z.object({
  q: z.string().optional().default(""),
});

const providersQuerySchema = z.object({
  all: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const slotsRouter = Router();
slotsRouter.use(requireAuth);

slotsRouter.post("/", async (req, res, next) => {
  try {
    const input = createSlotSchema.parse(req.body);
    const slot = await createSlot(req.user!, input);
    res.status(201).json(slot);
  } catch (err) {
    next(err);
  }
});

slotsRouter.post("/bulk", async (req, res, next) => {
  try {
    const input = bulkCreateSlotsSchema.parse(req.body);
    const result = await bulkCreateSlots(req.user!, input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

slotsRouter.patch("/:id", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = updateSlotSchema.parse(req.body);
    const slot = await editSlot(req.user!, id, input);
    res.json(slot);
  } catch (err) {
    next(err);
  }
});

slotsRouter.post("/:id/archive", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const slot = await archiveSlot(req.user!, id);
    res.json(slot);
  } catch (err) {
    next(err);
  }
});

slotsRouter.post("/:id/restore", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const slot = await restoreSlot(req.user!, id);
    res.json(slot);
  } catch (err) {
    next(err);
  }
});

slotsRouter.post("/:id/request", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = requestSlotSchema.parse(req.body);
    const slot = await requestSlot(req.user!, id, input);
    res.json(slot);
  } catch (err) {
    next(err);
  }
});

export const appointmentsSlotRouter = Router();

appointmentsSlotRouter.post("/:id/reassign", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = reassignAppointmentSchema.parse(req.body);
    const appointment = await reassignAppointment(req.user!, id, input.providerId);
    res.json(appointment);
  } catch (err) {
    next(err);
  }
});

export const scheduleRouter = Router();
scheduleRouter.use(requireAuth);

scheduleRouter.get("/", async (req, res, next) => {
  try {
    const query = scheduleQuerySchema.parse(req.query);
    const schedule = await getSchedule(
      req.user!,
      query.date,
      query.includeArchived ?? false
    );
    res.json(schedule);
  } catch (err) {
    next(err);
  }
});

scheduleRouter.get("/export", async (req, res, next) => {
  try {
    const query = scheduleExportQuerySchema.parse(req.query);
    const csv = await exportScheduleCsv(
      req.user!,
      query.date,
      query.providerId
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="schedule-${query.date}.csv"`
    );
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

export const pickersRouter = Router();
pickersRouter.use(requireAuth);

pickersRouter.get("/providers", async (req, res, next) => {
  try {
    const { all } = providersQuerySchema.parse(req.query);
    const providers = await listProviders(req.user!, all);
    res.json(providers);
  } catch (err) {
    next(err);
  }
});

pickersRouter.get("/patients", async (req, res, next) => {
  try {
    const { q } = patientQuerySchema.parse(req.query);
    const patients = await searchPatients(q);
    res.json(patients);
  } catch (err) {
    next(err);
  }
});
