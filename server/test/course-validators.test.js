import assert from "node:assert/strict";
import { test } from "node:test";
import {
  courseSchema,
  courseUpdateSchema,
  enrollmentSchema,
  materialTitleSchema,
  moduleSchema,
} from "../src/validators/courses.js";
import { Course } from "../src/models/Course.js";

test("courses initialize with an empty module list", () => {
  assert.deepEqual(new Course().modules, []);
});

test("course and module schemas validate required titles and optional descriptions", () => {
  assert.equal(courseSchema.safeParse({ title: "Graphic Design" }).success, true);
  assert.equal(moduleSchema.safeParse({ title: "Using GIMP" }).success, true);
  assert.equal(courseSchema.safeParse({ title: "x", description: "" }).success, false);
  assert.equal(moduleSchema.safeParse({ title: "Using GIMP", unexpected: true }).success, false);
});

test("publishing status is restricted to draft or published", () => {
  const course = { title: "Graphic Design", description: "", status: "published" };

  assert.equal(courseUpdateSchema.safeParse(course).success, true);
  assert.equal(courseUpdateSchema.safeParse({ ...course, status: "archived" }).success, false);
});

test("student enrollment requires a MongoDB object identifier", () => {
  assert.equal(enrollmentSchema.safeParse({ studentId: "507f1f77bcf86cd799439011" }).success, true);
  assert.equal(enrollmentSchema.safeParse({ studentId: "student-1" }).success, false);
});

test("material titles are bounded and non-empty", () => {
  assert.equal(materialTitleSchema.safeParse("Design guide").success, true);
  assert.equal(materialTitleSchema.safeParse(" ").success, false);
});
