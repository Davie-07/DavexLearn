import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import express from "express";
import { Assignment } from "../models/Assignment.js";
import { AssignmentSubmission } from "../models/AssignmentSubmission.js";
import { Course } from "../models/Course.js";
import { CourseEnrollment } from "../models/CourseEnrollment.js";
import { CourseMessage } from "../models/CourseMessage.js";
import { LearningSchedule } from "../models/LearningSchedule.js";
import { User } from "../models/User.js";
import { requireAuth, requireDatabase, requireRole, requireSameOrigin } from "../middleware/auth.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import {
  MAX_PRIVATE_IMAGE_BYTES,
  privateImagePath,
  removePrivateImage,
  savePrivateImage,
  validatePrivateImage,
} from "../services/privateImageStorage.js";
import {
  assignmentListSchema,
  assignmentSchema,
  courseMessageSchema,
  scheduleListSchema,
  scheduleSchema,
  submissionCommentSchema,
  submissionReviewSchema,
} from "../validators/learning.js";

const IMAGE_BODY_LIMIT = MAX_PRIVATE_IMAGE_BYTES - 1;
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];

function requireObjectId(value) {
  if (!/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(400, "INVALID_ID", "The requested resource identifier is invalid.");
  }
  return value;
}

function publicAssignment(assignment, courseTitle, moduleTitle = "") {
  return {
    id: assignment.id ?? assignment._id.toString(),
    courseId: assignment.courseId.toString(),
    courseTitle,
    moduleId: assignment.moduleId?.toString() ?? null,
    moduleTitle,
    title: assignment.title,
    instructions: assignment.instructions,
    dueAt: assignment.dueAt,
    status: assignment.status,
    createdAt: assignment.createdAt,
  };
}

function publicSubmission(submission) {
  if (!submission) return null;
  return {
    id: submission.id ?? submission._id.toString(),
    version: submission.version,
    status: submission.status,
    imageType: submission.imageType,
    size: submission.size,
    studentComment: submission.studentComment,
    grade: submission.grade,
    feedback: submission.feedback,
    submittedAt: submission.createdAt,
    reviewedAt: submission.reviewedAt,
  };
}

function publicSchedule(schedule, courseTitle) {
  return {
    id: schedule.id ?? schedule._id.toString(),
    courseId: schedule.courseId.toString(),
    courseTitle,
    title: schedule.title,
    description: schedule.description,
    startsAt: schedule.startsAt,
    endsAt: schedule.endsAt,
    status: schedule.status ?? "scheduled",
    completedAt: schedule.completedAt ?? null,
  };
}

function publicMessage(message, author) {
  return {
    id: message._id.toString(),
    parentId: message.parentId?.toString() ?? null,
    studentId: message.studentId.toString(),
    authorRole: message.authorRole,
    authorName: author?.fullName ?? "Account",
    message: message.message,
    createdAt: message.createdAt,
  };
}

async function findLatestSubmissions(assignmentIds, studentId) {
  if (assignmentIds.length === 0) return [];
  return AssignmentSubmission.find({
    assignmentId: { $in: assignmentIds },
    studentId,
  })
    .sort({ version: -1, createdAt: -1 })
    .select("assignmentId version status imageType size studentComment grade feedback reviewedAt createdAt")
    .lean();
}

async function getCourseTitles(courseIds) {
  const courses = await Course.find({ _id: { $in: courseIds } }).select("title modules").lean();
  return new Map(courses.map((course) => [
    course._id.toString(),
    {
      title: course.title,
      modules: new Map((course.modules ?? []).map((module) => [module._id.toString(), module.title])),
    },
  ]));
}

async function streamPrivateImage(response, fileKey, imageType) {
  const path = privateImagePath(fileKey);
  let fileStats;
  try {
    fileStats = await stat(path);
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new HttpError(404, "SUBMISSION_NOT_FOUND", "Project image was not found.");
    }
    throw error;
  }
  if (!fileStats.isFile()) {
    throw new HttpError(404, "SUBMISSION_NOT_FOUND", "Project image was not found.");
  }

  const extension = imageType === "image/jpeg" ? "jpg" : imageType.split("/")[1];
  response.set({
    "Cache-Control": "private, no-store",
    "Content-Disposition": `inline; filename="project.${extension}"`,
    "Content-Length": String(fileStats.size),
    "Content-Type": imageType,
    "X-Content-Type-Options": "nosniff",
  });
  await pipeline(createReadStream(path), response);
}

async function ensureStudentCourseAccess(courseId, studentId) {
  const course = await Course.findOne({ _id: courseId, status: "published" }).select("_id");
  if (!course || !await CourseEnrollment.exists({ courseId: course.id, studentId })) {
    throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
  }
  return course;
}

async function getCourseMessages(courseId) {
  const messages = await CourseMessage.find({ courseId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();
  messages.reverse();
  const authorIds = [...new Set(messages.map((message) => message.authorId.toString()))];
  const authors = await User.find({ _id: { $in: authorIds } }).select("fullName").lean();
  const authorsById = new Map(authors.map((author) => [author._id.toString(), author]));
  return messages.map((message) => publicMessage(
    message,
    authorsById.get(message.authorId.toString()),
  ));
}

export function createAdminLearningRouter({ accessTokenSecret, clientOrigin }) {
  const router = express.Router();
  router.use(requireDatabase);

  router.get(
    "/assignments",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { page, limit } = assignmentListSchema.parse(request.query);
      const [assignments, total] = await Promise.all([
        Assignment.find()
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Assignment.countDocuments(),
      ]);
      const courseIds = [...new Set(assignments.map((assignment) => assignment.courseId.toString()))];
      const courseTitles = await getCourseTitles(courseIds);
      const counts = await AssignmentSubmission.aggregate([
        { $match: { assignmentId: { $in: assignments.map((assignment) => assignment._id) } } },
        { $group: { _id: { assignmentId: "$assignmentId", studentId: "$studentId" } } },
        { $group: { _id: "$_id.assignmentId", count: { $sum: 1 } } },
      ]);
      const countsByAssignment = new Map(counts.map((entry) => [entry._id.toString(), entry.count]));

      response.json({
        success: true,
        data: {
          assignments: assignments.map((assignment) => {
            const course = courseTitles.get(assignment.courseId.toString());
            return {
              ...publicAssignment(
                assignment,
                course?.title ?? "Course",
                course?.modules.get(assignment.moduleId?.toString()) ?? "",
              ),
              submissionCount: countsByAssignment.get(assignment._id.toString()) ?? 0,
            };
          }),
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    }),
  );

  router.post(
    "/assignments",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = assignmentSchema.parse(request.body);
      const course = await Course.findById(input.courseId);
      const moduleId = input.moduleId || undefined;
      if (!course || (moduleId && !course.modules.id(moduleId))) {
        throw new HttpError(404, "COURSE_OR_MODULE_NOT_FOUND", "Course or module was not found.");
      }
      if (input.status === "published" && course.status !== "published") {
        throw new HttpError(409, "COURSE_NOT_PUBLISHED", "Publish the course before publishing its assignment.");
      }

      const assignment = await Assignment.create({
        ...input,
        moduleId,
        dueAt: input.dueAt || null,
        createdBy: request.auth.userId,
      });
      response.status(201).json({
        success: true,
        data: { assignment: publicAssignment(assignment, course.title) },
      });
    }),
  );

  router.patch(
    "/assignments/:assignmentId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = assignmentSchema.parse(request.body);
      const assignmentId = requireObjectId(request.params.assignmentId);
      const assignment = await Assignment.findById(assignmentId);
      const course = await Course.findById(input.courseId);
      const moduleId = input.moduleId || undefined;
      if (
        !assignment
        || !course
        || (moduleId && !course.modules.id(moduleId))
        || (input.status === "published" && course.status !== "published")
      ) {
        throw new HttpError(404, "ASSIGNMENT_OR_COURSE_NOT_FOUND", "Assignment or course was not found.");
      }
      if (
        assignment.courseId.toString() !== course._id.toString()
        && await AssignmentSubmission.exists({ assignmentId: assignment._id })
      ) {
        throw new HttpError(409, "ASSIGNMENT_HAS_SUBMISSIONS", "A project with submissions cannot be moved to another course.");
      }
      assignment.set({ ...input, moduleId, dueAt: input.dueAt || null });
      await assignment.save();
      response.json({ success: true, data: { assignment: publicAssignment(assignment, course.title) } });
    }),
  );

  router.get(
    "/submissions/:submissionId/versions",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { page, limit } = assignmentListSchema.parse(request.query);
      const submissionId = requireObjectId(request.params.submissionId);
      const currentSubmission = await AssignmentSubmission.findById(submissionId)
        .select("assignmentId studentId");
      if (!currentSubmission) {
        throw new HttpError(404, "SUBMISSION_NOT_FOUND", "Project submission was not found.");
      }
      const filter = {
        assignmentId: currentSubmission.assignmentId,
        studentId: currentSubmission.studentId,
      };
      const [submissions, total] = await Promise.all([
        AssignmentSubmission.find(filter)
          .sort({ version: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AssignmentSubmission.countDocuments(filter),
      ]);
      response.json({
        success: true,
        data: {
          submissions: submissions.map(publicSubmission),
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    }),
  );

  router.get(
    "/assignments/:assignmentId/submissions",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const assignmentId = requireObjectId(request.params.assignmentId);
      const assignment = await Assignment.findById(assignmentId).select("_id");
      if (!assignment) {
        throw new HttpError(404, "ASSIGNMENT_NOT_FOUND", "Assignment was not found.");
      }
      const latestSubmissions = await AssignmentSubmission.aggregate([
        { $match: { assignmentId: assignment._id } },
        { $sort: { studentId: 1, version: -1, createdAt: -1 } },
        { $group: { _id: "$studentId", latest: { $first: "$$ROOT" } } },
        { $sort: { "latest.createdAt": -1 } },
        { $limit: 100 },
        {
          $project: {
            _id: "$latest._id",
            studentId: "$_id",
            version: "$latest.version",
            status: "$latest.status",
            imageType: "$latest.imageType",
            size: "$latest.size",
            studentComment: "$latest.studentComment",
            grade: "$latest.grade",
            feedback: "$latest.feedback",
            reviewedAt: "$latest.reviewedAt",
            createdAt: "$latest.createdAt",
          },
        },
      ]);
      const students = await User.find({
        _id: { $in: latestSubmissions.map((submission) => submission.studentId) },
        role: "student",
      }).select("fullName admissionNumber").lean();
      const studentById = new Map(students.map((student) => [student._id.toString(), student]));
      response.json({
        success: true,
        data: {
          submissions: latestSubmissions.map((submission) => {
            const student = studentById.get(submission.studentId.toString());
            return {
              ...publicSubmission(submission),
              student: student
                ? { id: student._id.toString(), fullName: student.fullName, admissionNumber: student.admissionNumber }
                : null,
            };
          }),
        },
      });
    }),
  );

  router.get(
    "/submissions/:submissionId/image",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const submission = await AssignmentSubmission.findById(request.params.submissionId)
        .select("+storageKey");
      if (!submission) {
        throw new HttpError(404, "SUBMISSION_NOT_FOUND", "Project image was not found.");
      }
      await streamPrivateImage(response, submission.storageKey, submission.imageType);
    }),
  );

  router.patch(
    "/submissions/:submissionId/review",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = submissionReviewSchema.parse(request.body);
      const update = {
        status: input.status,
        feedback: input.feedback,
        reviewedBy: request.auth.userId,
        reviewedAt: new Date(),
      };
      if (input.status === "graded") {
        update.grade = input.grade;
      } else {
        update.grade = undefined;
      }
      const submission = await AssignmentSubmission.findOneAndUpdate(
        { _id: request.params.submissionId, status: "submitted" },
        update,
        { new: true, runValidators: true },
      ).select("-storageKey");
      if (!submission) {
        throw new HttpError(409, "SUBMISSION_NOT_REVIEWABLE", "This submission is no longer waiting for review.");
      }
      response.json({ success: true, data: { submission: publicSubmission(submission) } });
    }),
  );

  router.get(
    "/schedules",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const { page, limit } = scheduleListSchema.parse(request.query);
      const [schedules, total] = await Promise.all([
        LearningSchedule.find()
          .sort({ startsAt: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        LearningSchedule.countDocuments(),
      ]);
      const courseTitles = await getCourseTitles([...new Set(schedules.map((item) => item.courseId.toString()))]);
      response.json({
        success: true,
        data: {
          schedules: schedules.map((schedule) => publicSchedule(
            schedule,
            courseTitles.get(schedule.courseId.toString())?.title ?? "Course",
          )),
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    }),
  );

  router.post(
    "/schedules",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = scheduleSchema.parse(request.body);
      const course = await Course.findById(input.courseId).select("title");
      if (!course) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      const schedule = await LearningSchedule.create({ ...input, createdBy: request.auth.userId });
      response.status(201).json({
        success: true,
        data: { schedule: publicSchedule(schedule, course.title) },
      });
    }),
  );

  router.patch(
    "/schedules/:scheduleId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = scheduleSchema.parse(request.body);
      const scheduleId = requireObjectId(request.params.scheduleId);
      const [schedule, course] = await Promise.all([
        LearningSchedule.findById(scheduleId),
        Course.findById(input.courseId).select("title"),
      ]);
      if (!schedule || !course) {
        throw new HttpError(404, "SCHEDULE_OR_COURSE_NOT_FOUND", "Schedule or course was not found.");
      }
      if (schedule.status === "done") {
        throw new HttpError(409, "SCHEDULE_ALREADY_DONE", "Completed schedules cannot be edited.");
      }
      schedule.set(input);
      await schedule.save();
      response.json({
        success: true,
        data: { schedule: publicSchedule(schedule, course.title) },
      });
    }),
  );

  router.patch(
    "/schedules/:scheduleId/done",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const scheduleId = requireObjectId(request.params.scheduleId);
      const schedule = await LearningSchedule.findById(scheduleId);
      if (!schedule) {
        throw new HttpError(404, "SCHEDULE_NOT_FOUND", "Schedule was not found.");
      }
      if (schedule.endsAt > new Date()) {
        throw new HttpError(409, "SCHEDULE_NOT_ENDED", "A session can be marked done after its end time.");
      }
      if (schedule.status !== "done") {
        schedule.status = "done";
        schedule.completedAt = new Date();
        await schedule.save();
      }
      const course = await Course.findById(schedule.courseId).select("title");
      response.json({
        success: true,
        data: { schedule: publicSchedule(schedule, course?.title ?? "Course") },
      });
    }),
  );

  router.delete(
    "/schedules/:scheduleId",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const scheduleId = requireObjectId(request.params.scheduleId);
      const result = await LearningSchedule.deleteOne({ _id: scheduleId });
      if (result.deletedCount !== 1) {
        throw new HttpError(404, "SCHEDULE_NOT_FOUND", "Schedule was not found.");
      }
      response.json({ success: true, data: { deleted: true } });
    }),
  );

  router.get(
    "/courses/:courseId/questions",
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      if (!await Course.exists({ _id: request.params.courseId })) {
        throw new HttpError(404, "COURSE_NOT_FOUND", "Course was not found.");
      }
      response.json({ success: true, data: { messages: await getCourseMessages(request.params.courseId) } });
    }),
  );

  router.post(
    "/courses/:courseId/questions",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("admin"),
    asyncHandler(async (request, response) => {
      const input = courseMessageSchema.parse(request.body);
      if (!input.parentId) {
        throw new HttpError(400, "REPLY_REQUIRED", "Choose a student question to reply to.");
      }
      const parent = await CourseMessage.findOne({
        _id: input.parentId,
        courseId: request.params.courseId,
        parentId: null,
      }).select("_id studentId");
      if (!parent) {
        throw new HttpError(404, "QUESTION_NOT_FOUND", "Question was not found.");
      }
      await CourseMessage.create({
        courseId: request.params.courseId,
        studentId: parent.studentId,
        authorId: request.auth.userId,
        authorRole: "admin",
        parentId: parent.id,
        message: input.message,
      });
      response.status(201).json({
        success: true,
        data: { messages: await getCourseMessages(request.params.courseId) },
      });
    }),
  );

  return router;
}

export function createStudentLearningRouter({ accessTokenSecret, clientOrigin }) {
  const router = express.Router();
  router.use(requireDatabase);

  router.get(
    "/assignments",
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      const enrollments = await CourseEnrollment.find({ studentId: request.auth.userId })
        .select("courseId")
        .limit(100)
        .lean();
      const courseIds = enrollments.map((enrollment) => enrollment.courseId);
      const [courses, assignments] = await Promise.all([
        Course.find({ _id: { $in: courseIds }, status: "published" }).select("title modules").lean(),
        Assignment.find({ courseId: { $in: courseIds }, status: "published" })
          .sort({ dueAt: 1, createdAt: -1 })
          .limit(100)
          .lean(),
      ]);
      const coursesById = new Map(courses.map((course) => [course._id.toString(), course]));
      const latestSubmissions = await findLatestSubmissions(
        assignments.map((assignment) => assignment._id),
        request.auth.userId,
      );
      const submissionsByAssignment = new Map();
      for (const submission of latestSubmissions) {
        const key = submission.assignmentId.toString();
        if (!submissionsByAssignment.has(key)) {
          submissionsByAssignment.set(key, publicSubmission(submission));
        }
      }

      response.json({
        success: true,
        data: {
          assignments: assignments.map((assignment) => {
            const course = coursesById.get(assignment.courseId.toString());
            const module = (course?.modules ?? []).find((item) => item._id.toString() === assignment.moduleId?.toString());
            return {
              ...publicAssignment(assignment, course?.title ?? "Course", module?.title ?? ""),
              submission: submissionsByAssignment.get(assignment._id.toString()) ?? null,
            };
          }),
        },
      });
    }),
  );

  router.get(
    "/assignments/:assignmentId/submissions/versions",
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      const { page, limit } = assignmentListSchema.parse(request.query);
      const assignmentId = requireObjectId(request.params.assignmentId);
      const assignment = await Assignment.findOne({
        _id: assignmentId,
        status: "published",
      }).select("courseId");
      if (!assignment) {
        throw new HttpError(404, "ASSIGNMENT_NOT_FOUND", "Assignment was not found.");
      }
      await ensureStudentCourseAccess(assignment.courseId, request.auth.userId);
      const filter = {
        assignmentId: assignment._id,
        studentId: request.auth.userId,
      };
      const [submissions, total] = await Promise.all([
        AssignmentSubmission.find(filter)
          .sort({ version: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AssignmentSubmission.countDocuments(filter),
      ]);
      response.json({
        success: true,
        data: {
          submissions: submissions.map(publicSubmission),
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    }),
  );

  router.post(
    "/assignments/:assignmentId/submissions",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("student"),
    express.raw({ type: allowedImageTypes, limit: IMAGE_BODY_LIMIT }),
    asyncHandler(async (request, response) => {
      const contentType = request.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
      const imageValidation = validatePrivateImage(request.body, contentType);
      if (imageValidation === "too_large") {
        throw new HttpError(413, "IMAGE_TOO_LARGE", "Project images must be smaller than 10 MB.");
      }
      if (imageValidation === "invalid") {
        throw new HttpError(400, "INVALID_IMAGE", "Upload a valid JPEG, PNG, or WebP image smaller than 10 MB.");
      }

      const comment = submissionCommentSchema.parse(request.query.comment);
      const assignment = await Assignment.findOne({
        _id: request.params.assignmentId,
        status: "published",
      });
      if (!assignment) {
        throw new HttpError(404, "ASSIGNMENT_NOT_FOUND", "Assignment was not found.");
      }
      await ensureStudentCourseAccess(assignment.courseId, request.auth.userId);
      if (assignment.dueAt && assignment.dueAt <= new Date()) {
        throw new HttpError(409, "ASSIGNMENT_CLOSED", "The submission deadline has passed.");
      }

      const previousSubmission = await AssignmentSubmission.findOne({
        assignmentId: assignment.id,
        studentId: request.auth.userId,
      }).sort({ version: -1, createdAt: -1 }).select("version status");
      if (previousSubmission && previousSubmission.status !== "revision_requested") {
        throw new HttpError(409, "SUBMISSION_ALREADY_RECEIVED", "A new submission is allowed only after a revision is requested.");
      }

      const storageKey = await savePrivateImage(request.body, contentType);
      try {
        const submission = await AssignmentSubmission.create({
          assignmentId: assignment.id,
          courseId: assignment.courseId,
          studentId: request.auth.userId,
          version: (previousSubmission?.version ?? 0) + 1,
          storageKey,
          imageType: contentType,
          size: request.body.length,
          studentComment: comment,
          status: "submitted",
        });
        response.status(201).json({
          success: true,
          data: { submission: publicSubmission(submission) },
        });
      } catch (error) {
        await removePrivateImage(storageKey);
        throw error;
      }
    }),
  );

  router.get(
    "/submissions/:submissionId/image",
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      const submission = await AssignmentSubmission.findOne({
        _id: request.params.submissionId,
        studentId: request.auth.userId,
      }).select("+storageKey");
      if (!submission) {
        throw new HttpError(404, "SUBMISSION_NOT_FOUND", "Project image was not found.");
      }
      await streamPrivateImage(response, submission.storageKey, submission.imageType);
    }),
  );

  router.get(
    "/schedules",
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
      }).select("title");
      const courseTitles = new Map(courses.map((course) => [course.id, course.title]));
      const schedules = await LearningSchedule.find({ courseId: { $in: courses.map((course) => course._id) } })
        .sort({ startsAt: 1, _id: 1 })
        .limit(100)
        .lean();
      response.json({
        success: true,
        data: {
          schedules: schedules.map((schedule) => publicSchedule(
            schedule,
            courseTitles.get(schedule.courseId.toString()) ?? "Course",
          )),
        },
      });
    }),
  );

  router.get(
    "/courses/:courseId/questions",
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      await ensureStudentCourseAccess(request.params.courseId, request.auth.userId);
      response.json({ success: true, data: { messages: await getCourseMessages(request.params.courseId) } });
    }),
  );

  router.post(
    "/courses/:courseId/questions",
    requireSameOrigin(clientOrigin),
    requireAuth(accessTokenSecret),
    requireRole("student"),
    asyncHandler(async (request, response) => {
      const input = courseMessageSchema.parse(request.body);
      await ensureStudentCourseAccess(request.params.courseId, request.auth.userId);
      let studentId = request.auth.userId;
      let parentId = null;
      if (input.parentId) {
        const parent = await CourseMessage.findOne({
          _id: input.parentId,
          courseId: request.params.courseId,
          parentId: null,
        }).select("_id studentId");
        if (!parent) {
          throw new HttpError(404, "QUESTION_NOT_FOUND", "Question was not found.");
        }
        studentId = parent.studentId;
        parentId = parent.id;
      }
      await CourseMessage.create({
        courseId: request.params.courseId,
        studentId,
        authorId: request.auth.userId,
        authorRole: "student",
        parentId,
        message: input.message,
      });
      response.status(201).json({
        success: true,
        data: { messages: await getCourseMessages(request.params.courseId) },
      });
    }),
  );

  return router;
}
