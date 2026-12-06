import "../config/loadEnv.js";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import readline from "node:readline/promises";
import { z } from "zod";
import { getMongoConnectionOptions } from "../config/mongoOptions.js";
import { User } from "../models/User.js";

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  fullName: z.string().trim().min(2).max(120),
  password: z.string()
    .min(4)
    .max(72)
    .regex(/[a-z]/)
    .regex(/[A-Z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9\s]/)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});

function readHidden(prompt) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Run this provisioning command from an interactive terminal.");
  }

  process.stdout.write(prompt);
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    let value = "";
    const cleanup = () => {
      input.off("data", onData);
      input.setRawMode(false);
      process.stdout.write("\n");
    };
    const onData = (buffer) => {
      for (const character of buffer.toString("utf8")) {
        if (character === "\u0003") {
          cleanup();
          reject(new Error("Provisioning cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
        } else if (character >= " ") {
          value += character;
        }
      }
    };
    input.on("data", onData);
  });
}

async function provisionAdmin() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required to provision the initial administrator.");
  }

  const prompts = readline.createInterface({ input: process.stdin, output: process.stdout });
  let email;
  let fullName;
  try {
    email = await prompts.question("Administrator email: ");
    fullName = await prompts.question("Administrator full name: ");
  } finally {
    prompts.close();
  }

  const password = await readHidden("Administrator password: ");
  const confirmation = await readHidden("Confirm password: ");
  if (password !== confirmation) {
    throw new Error("Passwords do not match.");
  }
  const credentials = credentialsSchema.parse({ email, fullName, password });

  await mongoose.connect(process.env.MONGODB_URI, getMongoConnectionOptions());
  await User.init();
  if (await User.exists({ role: "admin" })) {
    throw new Error("An administrator already exists; initial provisioning is disabled.");
  }

  const passwordHash = await bcrypt.hash(credentials.password, 12);
  await User.create({
    role: "admin",
    fullName: credentials.fullName,
    email: credentials.email,
    status: "active",
    passwordHash,
  });
  console.log("Administrator account created.");
}

provisionAdmin()
  .catch((error) => {
    console.error(`Administrator provisioning failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
