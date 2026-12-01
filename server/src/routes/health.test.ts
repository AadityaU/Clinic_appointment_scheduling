import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";

describe("GET /api/health", () => {
  it("returns 200 ok with service metadata", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.service).toBe("clinic-scheduling-api");
    expect(res.body.roles).toEqual(["FRONT_DESK", "PROVIDER"]);
    expect(typeof res.body.timestamp).toBe("string");
  });
});
