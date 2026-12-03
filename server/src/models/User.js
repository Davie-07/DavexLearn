import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: ["admin", "student"],
    required: true,
    immutable: true,
  },
  fullName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  email: {
    type: String,
    lowercase: true,
    trim: true,
    maxlength: 254,
  },
  phone: {
    type: String,
    trim: true,
    maxlength: 30,
  },
  admissionNumber: {
    type: String,
    uppercase: true,
    trim: true,
  },
  status: {
    type: String,
    enum: ["pending_activation", "active", "suspended", "deleted"],
    required: true,
  },
  passwordHash: {
    type: String,
    select: false,
  },
  activationCodeHash: {
    type: String,
    select: false,
  },
  activationExpiresAt: {
    type: Date,
    select: false,
  },
  passwordResetCodeHash: {
    type: String,
    select: false,
  },
  passwordResetExpiresAt: {
    type: Date,
    select: false,
  },
}, {
  timestamps: true,
  strict: "throw",
});

userSchema.index(
  { admissionNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { admissionNumber: { $type: "string" } },
  },
);
userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: "string" } },
  },
);
userSchema.index(
  { role: 1 },
  { unique: true, partialFilterExpression: { role: "admin" } },
);
userSchema.index({ role: 1, status: 1, createdAt: -1 });

export const User = mongoose.model("User", userSchema);
