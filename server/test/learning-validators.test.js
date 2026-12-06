import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assignmentSchema,
  courseMessageSchema,
  scheduleSchema,
  submissionReviewSchema,
} from "../src/validators/learning.js";
import { LearningSchedule } from "../src/models/LearningSchedule.js";

const courseId = "507f1f77bcf86cd799439011";

test("projects validate course scope, instructions, and publication state", () => {
  const valid = assignmentSchema.safeParse({
    courseId,
    title: "Design a poster",
    instructions: "Submit your final poster as an image.",
  });
  const invalid = assignmentSchema.safeParse({
    courseId,
    title: "x",
    instructions: " ",
    status: "published",
  });

  assert.equal(valid.success, true);
  assert.equal(invalid.success, false);
});

test("grading requires a valid score, while revision requests only require feedback", () => {
  assert.equal(submissionReviewSchema.safeParse({
    status: "graded",
    grade: 82,
    feedback: "Clear composition.",
  }).success, true);
  assert.equal(submissionReviewSchema.safeParse({
    status: "graded",
    feedback: "Clear composition.",
  }).success, false);
  assert.equal(submissionReviewSchema.safeParse({
    status: "revision_requested",
    feedback: "Please improve the contrast.",
  }).success, true);
});

test("schedule requires valid ordered dates and course question text is bounded", () => {
  const start = "2026-12-01T10:00:00.000Z";
  assert.equal(scheduleSchema.safeParse({
    courseId,
    title: "Design review",
    startsAt: start,
    endsAt: "2026-12-01T11:00:00.000Z",
  }).success, true);
  assert.equal(scheduleSchema.safeParse({
    courseId,
    title: "Design review",
    startsAt: start,
    endsAt: start,
  }).success, false);
  assert.equal(courseMessageSchema.safeParse({ message: "How do I use layers?" }).success, true);
  assert.equal(courseMessageSchema.safeParse({ message: " " }).success, false);
});

test("schedules default to scheduled and done status is explicit", () => {
  const schedule = new LearningSchedule({
    courseId,
    title: "Design review",
    startsAt: new Date("2026-12-01T10:00:00.000Z"),
    endsAt: new Date("2026-12-01T11:00:00.000Z"),
    createdBy: courseId,
  });
  assert.equal(schedule.status, "scheduled");
  assert.equal(schedule.completedAt, null);
});
