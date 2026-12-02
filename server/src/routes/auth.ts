import { loginSchema } from "@clinic/shared";
import { Router } from "express";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from "../lib/session";
import { requireAuth } from "../middleware/auth";
import { loginWithPassword } from "../services/auth";

export const authRouter = Router();

authRouter.post("/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await loginWithPassword(input.email, input.password);
    const token = await signSessionToken({ userId: user.id, role: user.role });
    res.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json(req.user);
});
