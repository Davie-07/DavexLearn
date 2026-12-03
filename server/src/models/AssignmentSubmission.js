import mongoose from "mongoose";

const assignmentSubmissionSchema = new mongoose.Schema({
  assignmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Assignment",
    required: true,
    immutable: true,
  },
  courseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Course",
    required: true,
    immutable: true,
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    immutable: true,
  },
  version: {
    type: Number,
    required: true,
    min: 1,
  },
  storageKey: {
    type: String,
    required: true,
    select: false,
  },
  imageType: {
    type: String,
    enum: ["image/jpeg", "image/png", "image/webp"],
    required: true,
  },
  size: {
    type: Number,
    required: true,
    min: 1,
  },
  studentComment: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: "",
  },
  status: {
    type: String,
    enum: ["submitted", "revision_requested", "graded"],
    required: true,
  },
  grade: {
    type: Number,
    min: 0,
    max: 100,
  },
  feedback: {
    type: String,
    trim: true,
    maxlength: 3000,
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  reviewedAt: {
    type: Date,
  },
}, {
  timestamps: true,
});

assignmentSubmissionSchema.index(
  { assignmentId: 1, studentId: 1, version: -1 },
  { unique: true },
);
assignmentSubmissionSchema.index({ assignmentId: 1, status: 1, createdAt: -1 });
assignmentSubmissionSchema.index({ studentId: 1, createdAt: -1 });

export const AssignmentSubmission = mongoose.model("AssignmentSubmission", assignmentSubmissionSchema);
