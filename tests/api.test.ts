import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/api/server.js";

describe("POST /jobs", () => {
  it("returns 400 with empty body", async () => {
    await request(app).post("/jobs").send({}).expect(400);
  });

  it("returns 400 with empty string input", async () => {
    await request(app).post("/jobs").send({ input: "" }).expect(400);
  });

  it("returns 201 with valid input", async () => {
    const res = await request(app)
      .post("/jobs")
      .send({ input: "My kitchen sink is leaking" })
      .expect(201);

    expect(res.body).toHaveProperty("job_id");
    expect(res.body).toHaveProperty("response");
    expect(res.body).toHaveProperty("customer_update");
  });
});

describe("GET /jobs/:id", () => {
  it("returns 404 for nonexistent job", async () => {
    await request(app).get("/jobs/nonexistent-id").expect(404);
  });
});

describe("GET /jobs/:id/transcript", () => {
  it("returns 404 for nonexistent job", async () => {
    await request(app).get("/jobs/nonexistent-id/transcript").expect(404);
  });
});

describe("GET /api/info", () => {
  it("returns 200 with mode and businesses", async () => {
    const res = await request(app).get("/api/info").expect(200);
    expect(res.body).toHaveProperty("mode");
    expect(res.body).toHaveProperty("businesses");
    expect(Array.isArray(res.body.businesses)).toBe(true);
  });
});

describe("POST /jobs/:id/messages", () => {
  it("returns 404 for nonexistent job", async () => {
    await request(app)
      .post("/jobs/nonexistent-id/messages")
      .send({ intent: "classify", data: { raw_input: "test" } })
      .expect(404);
  });

  it("returns 400 with missing intent", async () => {
    // First create a job so we have a valid ID
    const createRes = await request(app)
      .post("/jobs")
      .send({ input: "My sink is leaking" })
      .expect(201);

    const jobId = createRes.body.job_id;

    await request(app)
      .post(`/jobs/${jobId}/messages`)
      .send({ data: { raw_input: "test" } })
      .expect(400);
  });
});
