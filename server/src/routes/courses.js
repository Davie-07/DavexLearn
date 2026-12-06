import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import express from "express";
import mongoose from "mongoose";
import { Assignment } from "../models/Assignment.js";
import { Course } from "../models/Course.js";
import { CourseEnrollment } from "../models/CourseEnrollment.js";
import { CourseMessage } from "../models/CourseMessage.js";
import { LearningSchedule } from "../models/LearningSchedule.js";
import { User } from "../models/User.js";
import { requireAuth, requireDatabase, requireRole, requireSameOrigin } from "../middleware/auth.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import {
  MAX_PRIVATE_PDF_BYTES,
  privatePdfPath,
  removePrivatePdf,
  savePrivatePdf,
  validatePrivatePdf,
} from "../services/privatePdfStorage.js";
import {
  courseListSchema,
  courseSchema,
  courseUpdateSchema,
  enrollmentSchema,
  materialTitleSchema,
  moduleSchema,
} from "../validators/courses.js";

const PDF_BODY_LIMIT = MAX_PRIVATE_PDF_BYTES - 1;

function publicMaterial(material) {
  return {
    id: material.id,
    title: material.title,
    size: material.size,
    contentType: material.contentType,
    createdAt: material.createdAt,
  };
}

function publicModule(module) {
  return {
    id: module.id,
    title: module.title,
    description: module.description,
    position: module.position,
    materials: module.materials.map(publicMaterial),
  };
}

function publicCourse(course, students = []) {
  return {
    id: course.id,
    title: course.title,
    description: course.description,
    status: course.status,
    modules: course.modules.map(publicModule),
    students,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  };
}

async function getEnrolledStudents(courses) {
  const courseIds = courses.map((course) => course._id);
  const enrollments = await CourseEnrollment.find({ courseId: { $in: courseIds } })
    .select("courseId studentId")
    .lean();
  const studentIds = [...new Set(enrollments.map((entry) => entry.studentId.toString()))];
  const students = await User.find({ _id: { $in: studentIds }, role: "student" })
    .select("fullName admissionNumber")
    .lean();
  const studentsById = new Map(students.map((student) => [student._id.toString(), student]));
  const studentsByCourse = new Map();
  for (const enrollment of enrollments) {
    const student = studentsById.get(enrollment.studentId.toString());
    if (!student) continue;
    const courseId = enrollment.courseId.toString();
    const courseStudents = studentsByCourse.get(courseId) ?? [];
    courseStudents.push({
      id: student._id.toString(),
      fullName: student.fullName,
      admissionNumber: student.admissionNumber,
    });
    studentsByCourse.set(courseId, courseStudents);
  }
  return studentsByCourse;
}

export function createAdminCoursesRouter({ accessTokenSecret, clientOrigin }) {
  const router = express.Router();
  router.use(requireDatabase);

  router.get(
    "/",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { page, limit } = courseListSchema.parse(request.query);
      const [courses, total] = await Promise.all([
        Course.find()
          .sort({ updatedAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit),
        Course.countDocuments(),
      ]);
      const studentsByCourse = await getEnrolledStudents(courses);
      response.json({
        success: true,
        data: {
          courses: courses.map((course) => publicCourse(
            course,
            studentsByCourse.get(course.id) ?? [],
          )),
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    }),
  );

  router.post(
    "/",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = courseSchema.parse(request.body);
      const course = await Course.create({ ...input, createdBy: request.auth.userId });
      response.status(201).json({ success: true, data: { course: publicCourse(course) } });
    }),
  );

  router.patch(
    "/:courseId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = courseUpdateSchema.parse(request.body);
      const course = await Course.findById(request.params.courseId);
      if (!course) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      if (input.status === "published" && course.modules.length === 0) {
        throw new HttpError(409, "COURSE_HAS_NO_MODULES", "Add at least one module before publishing this course.");
      }
      course.set(input);
      await course.save();
      response.json({ success: true, data: { course: publicCourse(course) } });
    }),
  );

  router.delete(
    "/:courseId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      if (!mongoose.isValidObjectId(request.params.courseId)) {
        throw new HttpError(400, "INVALID_IDENTIFIER", "A request identifier is invalid.");
      }
      const course = await Course.findById(request.params.courseId)
        .select("+modules.materials.storageKey");
      if (!course) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      const [hasEnrollments, hasAssignments, hasSchedules, hasQuestions] = await Promise.all([
        CourseEnrollment.exists({ courseId: course._id }),
        Assignment.exists({ courseId: course._id }),
        LearningSchedule.exists({ courseId: course._id }),
        CourseMessage.exists({ courseId: course._id }),
      ]);
      if (hasEnrollments || hasAssignments || hasSchedules || hasQuestions) {
        throw new HttpError(
          409,
          "COURSE_HAS_LEARNING_RECORDS",
          "This course has enrollments or learning records. Remove those first to protect student history.",
        );
      }

      const materialKeys = course.modules.flatMap((module) =>
        module.materials.map((material) => material.storageKey).filter(Boolean),
      );
      for (const storageKey of materialKeys) {
        await removePrivatePdf(storageKey);
      }
      await course.deleteOne();
      response.json({ success: true, data: { deleted: true } });
    }),
  );

  router.post(
    "/:courseId/modules",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = moduleSchema.parse(request.body);
      const course = await Course.findById(request.params.courseId);
      if (!course) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      course.modules.push({ ...input, position: course.modules.length + 1 });
      await course.save();
      response.status(201).json({
        success: true,
        data: { course: publicCourse(course), module: publicModule(course.modules.at(-1)) },
      });
    }),
  );

  router.post(
    "/:courseId/modules/:moduleId/materials",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    express.raw({ type: "application/pdf", limit: PDF_BODY_LIMIT }),
    asyncHandler(async (request, response) => {
      const title = materialTitleSchema.parse(request.query.title);
      const pdfValidation = validatePrivatePdf(request.body);
      if (pdfValidation === "too_large") {
        throw new HttpError(413, "PDF_TOO_LARGE", "PDF files must be smaller than 10 MB.");
      }
      if (pdfValidation === "invalid") {
        throw new HttpError(400, "INVALID_PDF", "The uploaded file is not a valid PDF.");
      }

      const course = await Course.findById(request.params.courseId);
      const module = course?.modules.id(request.params.moduleId);
      if (!course || !module) {
        throw new HttpError(404, "MODULE_NOT_FOUND", "Course module was not found.");
      }

      const storageKey = await savePrivatePdf(request.body);
      try {
        module.materials.push({
          title,
          storageKey,
          size: request.body.length,
          contentType: "application/pdf",
        });
        await course.save();
      } catch (error) {
        await removePrivatePdf(storageKey);
        throw error;
      }

      const material = module.materials.at(-1);
      response.status(201).json({
        success: true,
        data: { material: publicMaterial(material) },
      });
    }),
  );

  router.put(
    "/:courseId/enrollments",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { studentId } = enrollmentSchema.parse(request.body);
      const [course, student] = await Promise.all([
        Course.findById(request.params.courseId).select("_id"),
        User.findOne({ _id: studentId, role: "student", status: "active" }).select("_id"),
      ]);
      if (!course) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      if (!student) {
        throw new HttpError(404, "ACTIVE_STUDENT_NOT_FOUND", "Active student was not found.");
      }
      await CourseEnrollment.updateOne(
        { courseId: course.id, studentId: student.id },
        { $setOnInsert: { assignedBy: request.auth.userId } },
        { upsert: true },
      );
      response.json({ success: true, data: { enrolled: true } });
    }),
  );

  router.delete(
    "/:courseId/enrollments/:studentId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      if (!mongoose.isValidObjectId(request.params.studentId)) {
        throw new HttpError(400, "INVALID_IDENTIFIER", "A request identifier is invalid.");
      }
      const course = await Course.findById(request.params.courseId).select("_id");
      if (!course) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      await CourseEnrollment.deleteOne({
        courseId: course.id,
        studentId: request.params.studentId,
      });
      response.json({ success: true, data: { enrolled: false } });
    }),
  );

  return router;
}

export function createStudentCoursesRouter({ accessTokenSecret }) {
  const router = express.Router();
  router.use(requireDatabase);

  router.get(
    "/",
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      const enrollments = await CourseEnrollment.find({ studentId: request.auth.userId })
        .select("courseId")
        .limit(100)
        .lean();
      const courses = await Course.find({
        _id: { $in: enrollments.map((enrollment) => enrollment.courseId) },
        status: "published",
      })
        .sort({ updatedAt: -1, _id: -1 })
        .limit(100);
      response.json({
        success: true,
        data: { courses: courses.map((course) => publicCourse(course)) },
      });
    }),
  );

  router.get(
    "/:courseId/modules/:moduleId/materials/:materialId/view",
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      const course = await Course.findOne({
        _id: request.params.courseId,
        status: "published",
      }).select("+modules.materials.storageKey");
      const enrolled = course && await CourseEnrollment.exists({
        courseId: course.id,
        studentId: request.auth.userId,
      });
      const module = course?.modules.id(request.params.moduleId);
      const material = module?.materials.id(request.params.materialId);
      if (!enrolled || !material) {
        throw new HttpError(404, "MATERIAL_NOT_FOUND", "Learning material was not found.");
      }

      const filePath = privatePdfPath(material.storageKey);
      let fileStats;
      try {
        fileStats = await stat(filePath);
      } catch (error) {
        if (error?.code === "ENOENT") {
          throw new HttpError(404, "MATERIAL_NOT_FOUND", "Learning material was not found.");
        }
        throw error;
      }
      if (!fileStats.isFile()) {
        throw new HttpError(404, "MATERIAL_NOT_FOUND", "Learning material was not found.");
      }

      response.set({
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="material-${material.id}.pdf"`,
        "Content-Length": String(fileStats.size),
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
      });
      await pipeline(createReadStream(filePath), response);
    }),
  );

  return router;
}
