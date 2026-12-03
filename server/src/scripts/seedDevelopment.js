import "../config/loadEnv.js";
import mongoose from "mongoose";
import readline from "node:readline/promises";
import { User } from "../models/User.js";
import { AdmissionCounter } from "../models/AdmissionCounter.js";
import { getMongoConnectionOptions } from "../config/mongoOptions.js";
import { createActivationCode, allocateAdmissionNumber } from "../services/admissions.js";
import { assertDevelopmentSeedTarget } from "../utils/seedSafety.js";

const demoStudents = [
  { fullName: "Ada Example", email: "ada@example.test", phone: "+10000000001" },
  { fullName: "Sam Sample", email: "sam@example.test", phone: "+10000000002" },
  { fullName: "Riley Demo", email: "riley@example.test", phone: "+10000000003" },
];

async function seedDevelopment() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Development seed data may only be used when NODE_ENV=development.");
  }
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI must point to a dedicated development database.");
  }

  await mongoose.connect(process.env.MONGODB_URI, getMongoConnectionOptions());
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  let confirmation;
  try {
    console.log(`Target MongoDB database: ${mongoose.connection.db.databaseName}`);
    confirmation = await prompt.question("Type SEED to add sample student records: ");
  } finally {
    prompt.close();
  }

  assertDevelopmentSeedTarget({
    nodeEnv: process.env.NODE_ENV,
    databaseName: mongoose.connection.db.databaseName,
    confirmation,
  });
  await Promise.all([AdmissionCounter.init(), User.init()]);

  if (!await User.exists({ role: "admin" })) {
    throw new Error("No administrator exists. Run npm run provision-admin -w server first.");
  }

  for (const studentData of demoStudents) {
    const existing = await User.findOne({ email: studentData.email }).select("role");
    if (existing) {
      if (existing.role !== "student") {
        throw new Error(`Seed email ${studentData.email} belongs to a non-student account.`);
      }
      console.log(`Skipped existing sample account ${studentData.email}.`);
      continue;
    }

    const admissionNumber = await allocateAdmissionNumber();
    const { code, codeHash } = createActivationCode();
    await User.create({
      ...studentData,
      role: "student",
      admissionNumber,
      status: "pending_activation",
      activationCodeHash: codeHash,
      activationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    console.log(`Created ${studentData.email} (${admissionNumber}); one-time activation code: ${code}`);
  }
}

seedDevelopment()
  .catch((error) => {
    console.error(`Development seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
