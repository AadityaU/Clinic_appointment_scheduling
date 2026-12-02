import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { requireAuth } from "./middleware/auth";
import { errorHandler, NotFoundError } from "./middleware/errors";
import { alertsRouter } from "./routes/alerts";
import { appointmentsRouter } from "./routes/appointments";
import { authRouter } from "./routes/auth";
import { appointmentCareTeamRouter, meRouter } from "./routes/careTeam";
import { dashboardRouter } from "./routes/dashboard";
import { healthRouter } from "./routes/health";
import { appointmentNotesRouter, notesRouter } from "./routes/notes";
import {
  appointmentsSlotRouter,
  pickersRouter,
  scheduleRouter,
  slotsRouter,
} from "./routes/slots";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(express.json());
  app.use(cookieParser());

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/slots", slotsRouter);
  app.use(
    "/api/appointments",
    requireAuth,
    appointmentsRouter,
    appointmentsSlotRouter,
    appointmentNotesRouter,
    appointmentCareTeamRouter
  );
  app.use("/api/me", meRouter);
  app.use("/api/alerts", alertsRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/notes", notesRouter);
  app.use("/api/schedule", scheduleRouter);
  app.use("/api", pickersRouter);
  app.use("/api", (_req, _res, next) => {
    next(new NotFoundError("API route not found"));
  });

  app.use(errorHandler);

  return app;
}
