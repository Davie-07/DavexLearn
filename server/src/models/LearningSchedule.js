import mongoose from "mongoose";

const learningScheduleSchema = new mongoose.Schema({
  courseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Course",
    required: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 160,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: "",
  },
  startsAt: {
    type: Date,
    required: true,
  },
  endsAt: {
    type: Date,
    required: true,
  },
  status: {
    type: String,
    enum: ["scheduled", "done"],
    default: "scheduled",
    required: true,
  },
  completedAt: {
    type: Date,
    default: null,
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

learningScheduleSchema.index({ courseId: 1, startsAt: 1 });

export const LearningSchedule = mongoose.model("LearningSchedule", learningScheduleSchema);
