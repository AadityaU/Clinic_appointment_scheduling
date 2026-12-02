import {
  addSupportingProviderSchema,
  myAppointmentsQuerySchema,
} from "@clinic/shared";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import {
  addSupportingProvider,
  getMyAppointments,
  removeSupportingProvider,
} from "../services/careTeam";

const appointmentIdSchema = z.object({
  id: z.string().uuid("Invalid appointment id"),
});

const supportingParamsSchema = z.object({
  id: z.string().uuid("Invalid appointment id"),
  providerId: z.string().uuid("Invalid provider id"),
});

export const appointmentCareTeamRouter = Router();

appointmentCareTeamRouter.post("/:id/supporting", async (req, res, next) => {
  try {
    const { id } = appointmentIdSchema.parse(req.params);
    const input = addSupportingProviderSchema.parse(req.body);
    const added = await addSupportingProvider(req.user!, id, input.providerId);
    res.status(201).json(added);
  } catch (err) {
    next(err);
  }
});

appointmentCareTeamRouter.delete(
  "/:id/supporting/:providerId",
  async (req, res, next) => {
    try {
      const { id, providerId } = supportingParamsSchema.parse(req.params);
      await removeSupportingProvider(req.user!, id, providerId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get("/appointments", async (req, res, next) => {
  try {
    const { page, pageSize } = myAppointmentsQuerySchema.parse(req.query);
    const result = await getMyAppointments(req.user!, page, pageSize);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
