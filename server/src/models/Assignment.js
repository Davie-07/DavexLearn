import mongoose from "mongoose";

const assignmentSchema = new mongoose.Schema({
  courseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Course",
    required: true,
    index: true,
  },
  moduleId: {
    type: mongoose.Schema.Types.ObjectId,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 160,
  },
  instructions: {
    type: String,
    required: true,
    trim: true,
    maxlength: 5000,
  },
  dueAt: {
    type: Date,
    default: null,
  },
  status: {
    type: String,
    enum: ["draft", "published"],
    default: "draft",
    required: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    immutable: true,
  },
}, {
  timestamps: true,
});

assignmentSchema.index({ courseId: 1, status: 1, dueAt: 1 });
assignmentSchema.index({ createdAt: -1 });

export const Assignment = mongoose.model("Assignment", assignmentSchema);
