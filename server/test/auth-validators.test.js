import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activationSchema,
  createStudentSchema,
  passwordResetSchema,
  studentStatusSchema,
  updateStudentSchema,
} from "../src/validators/auth.js";
import { createAdmissionNumberCandidate } from "../src/services/admissions.js";

test("admission numbers use a random three-digit and letter suffix", () => {
  assert.equal(createAdmissionNumberCandidate(2026, 123, 13), "DVL-2026-123N");
  assert.match(createAdmissionNumberCandidate(2026, 7, 0), /^DVL-2026-007A$/);
});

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
    admissionNumber: "DVL-2026-123N",
    activationCode: "A".repeat(43),
    password: "Ab1!",
  });
  const legacyNumber = activationSchema.safeParse({
    admissionNumber: "DVL-2026-000124",
    activationCode: "A".repeat(43),
    password: "Ab1!",
  });
  const weak = activationSchema.safeParse({
    admissionNumber: "DVL-2026-123N",
    activationCode: "A".repeat(43),
    password: "Ab12",
  });
  const tooShort = activationSchema.safeParse({
    admissionNumber: "DVL-2026-123N",
    activationCode: "A".repeat(43),
    password: "A1!",
  });
  const whitespaceInsteadOfSymbol = activationSchema.safeParse({
    admissionNumber: "DVL-2026-123N",
    activationCode: "A".repeat(43),
    password: "Ab1 ",
  });

  assert.equal(valid.success, true);
  assert.equal(legacyNumber.success, true);
  assert.equal(weak.success, false);
  assert.equal(tooShort.success, false);
  assert.equal(whitespaceInsteadOfSymbol.success, false);
});

test("student status changes are restricted to active or suspended", () => {
  assert.equal(studentStatusSchema.safeParse({ status: "suspended" }).success, true);
  assert.equal(studentStatusSchema.safeParse({ status: "pending_activation" }).success, false);
  assert.equal(studentStatusSchema.safeParse({ status: "active", role: "admin" }).success, false);
});

test("password reset requires a valid admission number, one-time code and strong password", () => {
  const valid = passwordResetSchema.safeParse({
    admissionNumber: "DVL-2026-123N",
    resetCode: "A".repeat(43),
    password: "Ab1!",
  });
  const invalid = passwordResetSchema.safeParse({
    admissionNumber: "DVL-2026-123N",
    resetCode: "short",
    password: "Ab12",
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
