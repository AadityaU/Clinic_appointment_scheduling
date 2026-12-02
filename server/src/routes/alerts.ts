import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { dismissAlert, getAlertCount, listAlerts } from "../services/alerts";

const appointmentIdParamSchema = z.object({
  appointmentId: z.string().uuid("Invalid appointmentId"),
});

export const alertsRouter = Router();
alertsRouter.use(requireAuth);

alertsRouter.get("/", async (req, res, next) => {
  try {
    const alerts = await listAlerts(req.user!, new Date());
    res.json(alerts);
  } catch (err) {
    next(err);
  }
});

alertsRouter.get("/count", async (req, res, next) => {
  try {
    const result = await getAlertCount(req.user!, new Date());
    res.json(result);
  } catch (err) {
    next(err);
  }
});

alertsRouter.post("/:appointmentId/dismiss", async (req, res, next) => {
  try {
    const { appointmentId } = appointmentIdParamSchema.parse(req.params);
    await dismissAlert(req.user!, appointmentId, new Date());
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
