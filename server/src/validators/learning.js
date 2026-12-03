import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const optionalDate = z.union([
  z.literal(""),
  z.string().datetime({ offset: true }).transform((value) => new Date(value)),
]).optional();

export const assignmentSchema = z.object({
  courseId: objectId,
  moduleId: z.union([z.literal(""), objectId]).optional(),
  title: z.string().trim().min(2).max(160),
  instructions: z.string().trim().min(2).max(5000),
  dueAt: optionalDate,
  status: z.enum(["draft", "published"]).default("draft"),
}).strict();

export const assignmentListSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const submissionCommentSchema = z.string().trim().max(1000).default("");

export const submissionReviewSchema = z.object({
  status: z.enum(["revision_requested", "graded"]),
  grade: z.number().min(0).max(100).optional(),
  feedback: z.string().trim().min(1).max(3000),
}).strict().superRefine((value, context) => {
  if (value.status === "graded" && value.grade === undefined) {
    context.addIssue({
      code: "custom",
      path: ["grade"],
      message: "A grade is required when approving a project.",
    });
  }
});

export const scheduleSchema = z.object({
  courseId: objectId,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  endsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
}).strict().superRefine((value, context) => {
  if (value.endsAt <= value.startsAt) {
    context.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "The end time must be after the start time.",
    });
  }
});

export const scheduleListSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const courseMessageSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  parentId: z.union([z.literal(""), objectId]).optional(),
}).strict();
