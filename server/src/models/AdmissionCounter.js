import mongoose from "mongoose";

const admissionCounterSchema = new mongoose.Schema({
  _id: {
    type: Number,
    required: true,
  },
  sequence: {
    type: Number,
    required: true,
  },
});

export const AdmissionCounter = mongoose.model("AdmissionCounter", admissionCounterSchema);
