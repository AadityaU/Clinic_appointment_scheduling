import type { AuthUser, Role } from "@clinic/shared";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../lib/session";
import { ForbiddenError, UnauthenticatedError } from "./errors";

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (!token || typeof token !== "string") {
      throw new UnauthenticatedError();
    }

    let payload;
    try {
      payload = await verifySessionToken(token);
    } catch {
      throw new UnauthenticatedError("Invalid or expired session");
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        role: true,
        provider: { select: { id: true } },
      },
    });

    if (!user) {
      throw new UnauthenticatedError();
    }

    req.user = {
      id: user.id,
      name: user.name,
      role: user.role as Role,
      providerId: user.provider?.id ?? null,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthenticatedError());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError("You do not have permission to access this resource"));
      return;
    }
    next();
  };
}
