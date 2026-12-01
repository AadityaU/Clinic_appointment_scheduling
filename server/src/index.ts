import "dotenv/config";
import pino from "pino";
import { createApp } from "./app";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const port = Number(process.env.PORT ?? 4000);

const app = createApp();

app.listen(port, () => {
  logger.info({ port }, "Clinic scheduling API listening");
});
