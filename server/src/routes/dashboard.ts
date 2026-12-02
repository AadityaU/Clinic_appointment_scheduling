import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { getDashboard } from "../services/dashboard";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get("/", async (req, res, next) => {
  try {
    const data = await getDashboard(req.user!, new Date());
    res.json(data);
  } catch (err) {
    next(err);
  }
});
