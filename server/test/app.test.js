import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";

const clientOrigin = "http://localhost:5173";
const app = createApp({ clientOrigin, databaseConfigured: false });
let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("health endpoint returns service status and permits the configured client origin", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health`, {
    headers: { Origin: clientOrigin },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), clientOrigin);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-powered-by"), null);
  assert.equal(body.success, true);
  assert.equal(body.data.service, "davex-learn-api");
  assert.equal(body.data.status, "ok");
  assert.equal(body.data.database, "not-configured");
});

test("unknown origins are not granted cross-origin access", async () => {
  const response = await fetch(`${baseUrl}/api/v1/health`, {
    headers: { Origin: "https://untrusted.example" },
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("learner records remain unavailable when the database is disconnected", async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/students`);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.success, false);
  assert.equal(body.data, undefined);
  assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
});

test("course deletion, project history, schedules, and Q&A routes require a database", async () => {
  const requests = [
    { path: "/api/v1/admin/courses/507f1f77bcf86cd799439011", method: "DELETE" },
    { path: "/api/v1/admin/learning/assignments", method: "GET" },
    { path: "/api/v1/admin/learning/assignments/507f1f77bcf86cd799439011", method: "PATCH" },
    { path: "/api/v1/admin/learning/submissions/507f1f77bcf86cd799439011/versions", method: "GET" },
    { path: "/api/v1/admin/learning/schedules", method: "GET" },
    { path: "/api/v1/admin/learning/schedules/507f1f77bcf86cd799439011", method: "PATCH" },
    { path: "/api/v1/admin/learning/schedules/507f1f77bcf86cd799439011/done", method: "PATCH" },
    { path: "/api/v1/admin/learning/courses/507f1f77bcf86cd799439011/questions", method: "GET" },
    { path: "/api/v1/student/learning/assignments", method: "GET" },
    { path: "/api/v1/student/learning/assignments/507f1f77bcf86cd799439011/submissions/versions", method: "GET" },
    { path: "/api/v1/student/learning/schedules", method: "GET" },
    { path: "/api/v1/student/learning/courses/507f1f77bcf86cd799439011/questions", method: "GET" },
  ];

  for (const request of requests) {
    const response = await fetch(`${baseUrl}${request.path}`, { method: request.method });
    const body = await response.json();

    assert.equal(response.status, 503, request.path);
    assert.equal(body.error.code, "DATABASE_UNAVAILABLE", request.path);
    assert.equal(body.data, undefined, request.path);
  }
});

test("unknown API routes return a consistent not-found response", async () => {
  const response = await fetch(`${baseUrl}/api/v1/not-a-route`);
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.success, false);
  assert.equal(body.error.code, "NOT_FOUND");
});
