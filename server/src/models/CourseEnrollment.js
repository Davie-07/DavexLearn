import mongoose from "mongoose";

const courseEnrollmentSchema = new mongoose.Schema({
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
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    immutable: true,
  },
}, {
  timestamps: true,
});

courseEnrollmentSchema.index({ courseId: 1, studentId: 1 }, { unique: true });
courseEnrollmentSchema.index({ studentId: 1, createdAt: -1 });

export const CourseEnrollment = mongoose.model("CourseEnrollment", courseEnrollmentSchema);
