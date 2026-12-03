import { randomBytes, createHash } from "node:crypto";
import { AdmissionCounter } from "../models/AdmissionCounter.js";

export async function allocateAdmissionNumber(date = new Date()) {
  const year = date.getUTCFullYear();
  let counter;

  try {
    counter = await AdmissionCounter.findOneAndUpdate(
      { _id: year },
      { $inc: { sequence: 1 } },
      { new: true, upsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }

    counter = await AdmissionCounter.findOneAndUpdate(
      { _id: year },
      { $inc: { sequence: 1 } },
      { new: true },
    );
  }

  return `DVL-${year}-${String(counter.sequence).padStart(6, "0")}`;
}

export function createActivationCode() {
  const code = randomBytes(32).toString("base64url");
  const codeHash = createHash("sha256").update(code).digest("hex");
  return { code, codeHash };
}
