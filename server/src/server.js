import "./config/loadEnv.js";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { AdmissionCounter } from "./models/AdmissionCounter.js";
import { Assignment } from "./models/Assignment.js";
import { AssignmentSubmission } from "./models/AssignmentSubmission.js";
import { AuthSession } from "./models/AuthSession.js";
import { Course } from "./models/Course.js";
import { CourseEnrollment } from "./models/CourseEnrollment.js";
import { CourseMessage } from "./models/CourseMessage.js";
import { LearningSchedule } from "./models/LearningSchedule.js";
import { User } from "./models/User.js";
import { getMongoConnectionOptions } from "./config/mongoOptions.js";

const port = Number(process.env.PORT ?? 4000);
const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://127.0.0.1:5173";
const accessTokenSecret = process.env.ACCESS_TOKEN_SECRET;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
if (process.env.NODE_ENV === "production" && !process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI is required in production.");
}
if (process.env.MONGODB_URI && (!accessTokenSecret || Buffer.byteLength(accessTokenSecret) < 32)) {
  throw new Error("ACCESS_TOKEN_SECRET must contain at least 32 bytes when MongoDB is configured.");
}

const app = createApp({
  clientOrigin,
  accessTokenSecret,
  isProduction: process.env.NODE_ENV === "production",
  databaseConfigured: Boolean(process.env.MONGODB_URI),
});
let server;

async function start() {
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI, getMongoConnectionOptions());
    await Promise.all([
      AdmissionCounter.init(),
      Assignment.init(),
      AssignmentSubmission.init(),
      AuthSession.init(),
      Course.init(),
      CourseEnrollment.init(),
      CourseMessage.init(),
      LearningSchedule.init(),
      User.init(),
    ]);
    console.log("Connected to MongoDB.");
  }

  server = app.listen(port, () => {
    console.log(`DAVEX LEARN API listening on port ${port}`);
  });
}

async function shutdown(signal) {
  console.log(`${signal} received; closing HTTP server.`);
  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } catch (error) {
    console.error("Failed to shut down cleanly.", error);
    process.exitCode = 1;
  }
}

process.on("SIGINT", () => { void shutdown("SIGINT"); });
process.on("SIGTERM", () => { void shutdown("SIGTERM"); });

start().catch((error) => {
  if (error?.name === "MongooseServerSelectionError") {
    console.error(
      "MongoDB is unreachable. For Atlas, allowlist this computer's current public IP, "
      + "check the database user's password (URL-encode special characters), and verify the connection URI.",
    );
  } else {
    console.error("Failed to start DAVEX LEARN API.", error);
  }
  process.exitCode = 1;
});
