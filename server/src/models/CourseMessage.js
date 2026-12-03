import mongoose from "mongoose";

const courseMessageSchema = new mongoose.Schema({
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
  authorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    immutable: true,
  },
  authorRole: {
    type: String,
    enum: ["admin", "student"],
    required: true,
    immutable: true,
  },
  parentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "CourseMessage",
    default: null,
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000,
  },
}, {
  timestamps: true,
});

courseMessageSchema.index({ courseId: 1, createdAt: -1 });
courseMessageSchema.index({ parentId: 1, createdAt: 1 });
courseMessageSchema.index({ studentId: 1, createdAt: -1 });

export const CourseMessage = mongoose.model("CourseMessage", courseMessageSchema);
