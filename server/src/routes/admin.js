import express from "express";
import { AuthSession } from "../models/AuthSession.js";
import { User } from "../models/User.js";
import { requireAuth, requireDatabase, requireRole, requireSameOrigin } from "../middleware/auth.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { allocateAdmissionNumber, createActivationCode } from "../services/admissions.js";
import {
  createStudentSchema,
  studentListSchema,
  studentStatusSchema,
  updateStudentSchema,
} from "../validators/auth.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toStudentRecord(student) {
  return {
    id: student.id,
    fullName: student.fullName,
    admissionNumber: student.admissionNumber,
    email: student.email,
    phone: student.phone,
    status: student.status,
    createdAt: student.createdAt,
  };
}

export function createAdminRouter({ accessTokenSecret, clientOrigin }) {
  const router = express.Router();
  router.use(requireDatabase);

  router.post(
    "/students",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = createStudentSchema.parse(request.body);
      const admissionNumber = await allocateAdmissionNumber();
      const { code, codeHash } = createActivationCode();

      const student = await User.create({
        role: "student",
        fullName: input.fullName,
        phone: input.phone,
        email: input.email,
        admissionNumber,
        status: "pending_activation",
        activationCodeHash: codeHash,
        activationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      response.status(201).json({
        success: true,
        data: {
          student: toStudentRecord(student),
          activationCode: code,
          activationCodeExpiresAt: student.activationExpiresAt,
        },
      });
    }),
  );

  router.get(
    "/students",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { page, limit, search, status } = studentListSchema.parse(request.query);
      const filter = { role: "student", status: { $ne: "deleted" } };
      if (status) {
        filter.status = status;
      }
      if (search) {
        const expression = new RegExp(escapeRegex(search), "i");
        filter.$or = [
          { fullName: expression },
          { admissionNumber: expression },
          { email: expression },
          { phone: expression },
        ];
      }

      const [students, total] = await Promise.all([
        User.find(filter)
          .select("fullName admissionNumber email phone status createdAt")
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        User.countDocuments(filter),
      ]);

      response.json({
        success: true,
        data: {
          students: students.map((student) => ({
            fullName: student.fullName,
            id: student._id.toString(),
            admissionNumber: student.admissionNumber,
            email: student.email,
            phone: student.phone,
            status: student.status,
            createdAt: student.createdAt,
          })),
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    }),
  );

  router.patch(
    "/students/:studentId/status",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { status } = studentStatusSchema.parse(request.body);

      const student = await User.findOne({
        _id: request.params.studentId,
        role: "student",
        status: { $in: ["active", "suspended"] },
      }).select("_id");
      if (!student) {
        throw new HttpError(404, "STUDENT_NOT_FOUND", "Student was not found.");
      }

      if (status === "active") {
        await AuthSession.updateMany(
          { userId: student.id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
      }

      const updatedStudent = await User.findOneAndUpdate(
        { _id: student.id, role: "student", status: { $in: ["active", "suspended"] } },
        { $set: { status } },
        { new: true, runValidators: true },
      ).select("fullName admissionNumber email phone status createdAt");

      if (!updatedStudent) {
        throw new HttpError(404, "STUDENT_NOT_FOUND", "Student was not found.");
      }

      if (status === "suspended") {
        await AuthSession.updateMany(
          { userId: updatedStudent.id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
      }

      response.json({ success: true, data: { student: toStudentRecord(updatedStudent) } });
    }),
  );

  router.post(
    "/students/:studentId/activation-code",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { code, codeHash } = createActivationCode();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const student = await User.findOneAndUpdate(
        { _id: request.params.studentId, role: "student", status: "pending_activation" },
        {
          $set: { activationCodeHash: codeHash, activationExpiresAt: expiresAt },
          $unset: { passwordResetCodeHash: 1, passwordResetExpiresAt: 1 },
        },
        { new: true },
      ).select("fullName admissionNumber");

      if (!student) {
        throw new HttpError(404, "PENDING_STUDENT_NOT_FOUND", "Pending student was not found.");
      }

      response.json({
        success: true,
        data: { student: toStudentRecord(student), activationCode: code, activationCodeExpiresAt: expiresAt },
      });
    }),
  );

  router.post(
    "/students/:studentId/password-reset-code",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { code, codeHash } = createActivationCode();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const student = await User.findOneAndUpdate(
        { _id: request.params.studentId, role: "student", status: "active" },
        {
          $set: { passwordResetCodeHash: codeHash, passwordResetExpiresAt: expiresAt },
          $unset: { activationCodeHash: 1, activationExpiresAt: 1 },
        },
        { new: true },
      ).select("fullName admissionNumber");

      if (!student) {
        throw new HttpError(404, "ACTIVE_STUDENT_NOT_FOUND", "Active student was not found.");
      }

      response.json({
        success: true,
        data: { student: toStudentRecord(student), resetCode: code, resetCodeExpiresAt: expiresAt },
      });
    }),
  );

  router.patch(
    "/students/:studentId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = updateStudentSchema.parse(request.body);
      const update = { $set: { fullName: input.fullName, phone: input.phone } };
      if (input.email) {
        update.$set.email = input.email;
      } else {
        update.$unset = { email: 1 };
      }

      const student = await User.findOneAndUpdate(
        { _id: request.params.studentId, role: "student", status: { $ne: "deleted" } },
        update,
        { new: true, runValidators: true },
      ).select("fullName admissionNumber email phone status createdAt");
      if (!student) {
        throw new HttpError(404, "STUDENT_NOT_FOUND", "Student was not found.");
      }

      response.json({ success: true, data: { student: toStudentRecord(student) } });
    }),
  );

  router.delete(
    "/students/:studentId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const student = await User.findOneAndUpdate(
        { _id: request.params.studentId, role: "student", status: { $ne: "deleted" } },
        { $set: { status: "deleted" } },
        { new: true },
      ).select("_id");
      if (!student) {
        throw new HttpError(404, "STUDENT_NOT_FOUND", "Student was not found.");
      }

      await AuthSession.updateMany(
        { userId: student.id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      response.json({ success: true, data: { deleted: true } });
    }),
  );

  return router;
}
