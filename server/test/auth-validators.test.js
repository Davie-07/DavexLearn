import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activationSchema,
  createStudentSchema,
  passwordResetSchema,
  studentStatusSchema,
  updateStudentSchema,
} from "../src/validators/auth.js";

test("student registration does not accept a client-selected admission number", () => {
  const result = createStudentSchema.safeParse({
    fullName: "Alex Learner",
    phone: "+15550101010",
    admissionNumber: "DVL-2026-000001",
  });

  assert.equal(result.success, false);
});

test("activation requires a strong password and a well-formed admission number", () => {
  const valid = activationSchema.safeParse({
    admissionNumber: "DVL-2026-000124",
    activationCode: "A".repeat(43),
    password: "StrongPassword123",
  });
  const weak = activationSchema.safeParse({
    admissionNumber: "DVL-2026-000124",
    activationCode: "A".repeat(43),
    password: "weak",
  });

  assert.equal(valid.success, true);
  assert.equal(weak.success, false);
});

test("student status changes are restricted to active or suspended", () => {
  assert.equal(studentStatusSchema.safeParse({ status: "suspended" }).success, true);
  assert.equal(studentStatusSchema.safeParse({ status: "pending_activation" }).success, false);
  assert.equal(studentStatusSchema.safeParse({ status: "active", role: "admin" }).success, false);
});

test("password reset requires a valid admission number, one-time code and strong password", () => {
  const valid = passwordResetSchema.safeParse({
    admissionNumber: "DVL-2026-000124",
    resetCode: "A".repeat(43),
    password: "StrongPassword123",
  });
  const invalid = passwordResetSchema.safeParse({
    admissionNumber: "DVL-2026-000124",
    resetCode: "short",
    password: "weak",
  });

  assert.equal(valid.success, true);
  assert.equal(invalid.success, false);
});

test("student profile updates validate contact details and allow clearing email", () => {
  const valid = updateStudentSchema.safeParse({
    fullName: "Alex Learner",
    phone: "+15550101010",
    email: "",
  });
  const invalid = updateStudentSchema.safeParse({
    fullName: "Alex Learner",
    phone: "+15550101010",
    email: "not-an-email",
  });

  assert.equal(valid.success, true);
  assert.equal(invalid.success, false);
});
