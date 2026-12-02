import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "./middleware/errors";
import { authRouter } from "./routes/auth";
import { healthRouter } from "./routes/health";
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
  app.use("/api/appointments", appointmentsSlotRouter);
  app.use("/api/schedule", scheduleRouter);
  app.use("/api", pickersRouter);

  app.use(errorHandler);

  return app;
}
