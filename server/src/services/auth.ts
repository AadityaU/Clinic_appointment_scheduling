import type { AuthUser, Role } from "@clinic/shared";
import bcrypt from "bcryptjs";
import { prisma } from "../db";
import { UnauthenticatedError } from "../middleware/errors";

export async function loginWithPassword(
  email: string,
  password: string
): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      name: true,
      role: true,
      passwordHash: true,
      provider: { select: { id: true } },
    },
  });

  if (!user) {
    throw new UnauthenticatedError("invalid email or password");
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new UnauthenticatedError("invalid email or password");
  }

  return {
    id: user.id,
    name: user.name,
    role: user.role as Role,
    providerId: user.provider?.id ?? null,
  };
}
