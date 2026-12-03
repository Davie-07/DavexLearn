import { z } from "zod";

export const courseSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(""),
}).strict();

export const courseUpdateSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(""),
  status: z.enum(["draft", "published"]),
}).strict();

export const moduleSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(""),
}).strict();

export const courseListSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const materialTitleSchema = z.string().trim().min(2).max(120);

export const enrollmentSchema = z.object({
  studentId: z.string().regex(/^[a-f\d]{24}$/i),
}).strict();
