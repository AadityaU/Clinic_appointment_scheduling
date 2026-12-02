import { Role } from "@clinic/shared";
import bcrypt from "bcryptjs";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";

const { mockFindUnique } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: {
      findUnique: mockFindUnique,
    },
  },
}));

describe("Auth routes", () => {
  const app = createApp();
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash("Demo@1234", 10);
  });

  it("logs in with valid credentials and sets an httpOnly session cookie", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "user-1",
      name: "Priya Sharma",
      role: Role.FRONT_DESK,
      passwordHash,
      provider: null,
    });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "priya@clinic.local", password: "Demo@1234" });

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: "user-1",
      name: "Priya Sharma",
      role: Role.FRONT_DESK,
      providerId: null,
    });

    const setCookie = res.headers["set-cookie"]?.[0];
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain("clinic_session=");
    expect(setCookie).toContain("HttpOnly");
  });

  it("returns 401 with generic message on wrong password", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "user-1",
      name: "Priya Sharma",
      role: Role.FRONT_DESK,
      passwordHash,
      provider: null,
    });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "priya@clinic.local", password: "WrongPassword" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: "UNAUTHENTICATED",
      message: "invalid email or password",
    });
  });

  it("returns 401 with generic message on unknown email", async () => {
    mockFindUnique.mockResolvedValueOnce(null);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@clinic.local", password: "Demo@1234" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: "UNAUTHENTICATED",
      message: "invalid email or password",
    });
  });

  it("returns 401 on GET /api/auth/me without a session cookie", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("UNAUTHENTICATED");
  });

  it("returns current user on GET /api/auth/me with valid cookie and clears it on logout", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "user-2",
      name: "Dr. Ananya Rao",
      role: Role.PROVIDER,
      passwordHash,
      provider: { id: "prov-1" },
    });

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "dr.rao@clinic.local", password: "Demo@1234" });

    const cookie = loginRes.headers["set-cookie"]?.[0];
    expect(cookie).toBeDefined();

    mockFindUnique.mockResolvedValueOnce({
      id: "user-2",
      name: "Dr. Ananya Rao",
      role: Role.PROVIDER,
      provider: { id: "prov-1" },
    });

    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookie!);

    expect(meRes.status).toBe(200);
    expect(meRes.body).toEqual({
      id: "user-2",
      name: "Dr. Ananya Rao",
      role: Role.PROVIDER,
      providerId: "prov-1",
    });

    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookie!);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers["set-cookie"]?.[0]).toContain("clinic_session=;");
  });
});
