import { transitionAppointmentSchema } from "@clinic/shared";
import { Router } from "express";
import { z } from "zod";
import {
  getAppointmentDetail,
  transitionAppointment,
} from "../services/appointments";

const idParamSchema = z.object({
  id: z.string().uuid("Invalid appointment id"),
});

export const appointmentsRouter = Router();

appointmentsRouter.get("/:id", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const detail = await getAppointmentDetail(req.user!, id, new Date());
    res.json(detail);
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post("/:id/transition", async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = transitionAppointmentSchema.parse(req.body);
    const detail = await transitionAppointment(
      req.user!,
      id,
      input.to,
      input.reason,
      new Date()
    );
    res.json(detail);
  } catch (err) {
    next(err);
  }
});
