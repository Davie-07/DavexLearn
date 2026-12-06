import { z } from "zod";

const admissionNumberPattern = /^DVL-\d{4}-(?:\d{3}[A-Z]|\d{6,})$/;
const password = z.string()
  .min(4)
  .max(72)
  .regex(/[a-z]/, "Password must include a lowercase letter.")
  .regex(/[A-Z]/, "Password must include an uppercase letter.")
  .regex(/[0-9]/, "Password must include a number.")
  .regex(/[^A-Za-z0-9\s]/, "Password must include a special character.")
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be 72 bytes or fewer.");

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(254).transform((value) => value.toUpperCase()),
  password: z.string().min(1).max(128),
}).strict();

export const activationSchema = z.object({
  admissionNumber: z.string().trim().toUpperCase().regex(admissionNumberPattern),
  activationCode: z.string().min(32).max(64).regex(/^[A-Za-z0-9_-]+$/),
  password,
}).strict();

export const passwordResetSchema = z.object({
  admissionNumber: z.string().trim().toUpperCase().regex(admissionNumberPattern),
  resetCode: z.string().min(32).max(64).regex(/^[A-Za-z0-9_-]+$/),
  password,
}).strict();

export const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
}).strict();

export const updateStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30),
  email: z.union([
    z.literal(""),
    z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  ]),
}).strict();

export const studentListSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["pending_activation", "active", "suspended"]).optional(),
});

export const studentStatusSchema = z.object({
  status: z.enum(["active", "suspended"]),
}).strict();
