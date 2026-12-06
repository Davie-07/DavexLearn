import { randomBytes, randomInt, createHash } from "node:crypto";
import { User } from "../models/User.js";

export function createAdmissionNumberCandidate(year, digits = randomInt(0, 1000), letterIndex = randomInt(0, 26)) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return `DVL-${year}-${String(digits).padStart(3, "0")}${letters[letterIndex]}`;
}

export async function allocateAdmissionNumber(date = new Date()) {
  const year = date.getUTCFullYear();

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const admissionNumber = createAdmissionNumberCandidate(year);
    if (!await User.exists({ admissionNumber })) {
      return admissionNumber;
    }
  }

  throw new Error("Unable to allocate a unique admission number. Please try again.");
}

export function createActivationCode() {
  const code = randomBytes(32).toString("base64url");
  const codeHash = createHash("sha256").update(code).digest("hex");
  return { code, codeHash };
}
