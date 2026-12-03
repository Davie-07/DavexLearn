import mongoose from "mongoose";

const materialSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  storageKey: {
    type: String,
    required: true,
    select: false,
  },
  size: {
    type: Number,
    required: true,
    min: 1,
  },
  contentType: {
    type: String,
    enum: ["application/pdf"],
    required: true,
  },
}, {
  timestamps: true,
});

const moduleSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: "",
  },
  position: {
    type: Number,
    required: true,
    min: 1,
  },
  materials: {
    type: [materialSchema],
    default: [],
  },
}, {
  timestamps: true,
});

const courseSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: "",
  },
  status: {
    type: String,
    enum: ["draft", "published"],
    default: "draft",
    required: true,
  },
  modules: {
    type: [moduleSchema],
    default: [],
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

courseSchema.index({ status: 1, updatedAt: -1 });
courseSchema.index({ createdBy: 1, updatedAt: -1 });

export const Course = mongoose.model("Course", courseSchema);
export const courseModuleSchema = moduleSchema;
