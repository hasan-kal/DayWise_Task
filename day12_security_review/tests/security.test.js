const request = require("supertest");
const { app, parsePositiveInt } = require("../src/server");

describe("Day 12 security checks", () => {
  test("rejects malformed id input to reduce injection-style payload abuse", async () => {
    const response = await request(app)
      .get("/api/progress/101%20OR%201=1")
      .set("x-user-id", "101");

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid user id");
  });

  test("prevents IDOR / broken access control across users", async () => {
    const response = await request(app)
      .get("/api/progress/202")
      .set("x-user-id", "101");

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Forbidden");
  });

  test("returns only caller-owned progress", async () => {
    const response = await request(app)
      .get("/api/progress/101")
      .set("x-user-id", "101");

    expect(response.status).toBe(200);
    expect(response.body.userId).toBe(101);
    expect(response.body.total).toBeGreaterThanOrEqual(0);
  });

  test("does not leak secret values from config endpoint", async () => {
    process.env.COACHING_API_KEY = "super-secret-value";

    const response = await request(app)
      .get("/api/config")
      .set("x-user-id", "101");

    expect(response.status).toBe(200);
    expect(response.body.coachingApiKeyConfigured).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain("super-secret-value");
  });

  test("helper only accepts positive integers", () => {
    expect(parsePositiveInt("123")).toBe(123);
    expect(parsePositiveInt("0")).toBeNull();
    expect(parsePositiveInt("abc")).toBeNull();
    expect(parsePositiveInt("1 OR 1=1")).toBeNull();
  });
});
