import { Router } from "express";
import { Role } from "@clinic/shared";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.json({
    status: "ok",
    service: "clinic-scheduling-api",
    roles: Object.values(Role),
    timestamp: new Date().toISOString(),
  });
});
