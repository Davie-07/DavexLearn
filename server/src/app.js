import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import { createAdminRouter } from "./routes/admin.js";
import { createAuthRouter } from "./routes/auth.js";
import {
  createAdminCoursesRouter,
  createStudentCoursesRouter,
} from "./routes/courses.js";
import {
  createAdminLearningRouter,
  createStudentLearningRouter,
} from "./routes/learning.js";
import { errorHandler } from "./middleware/errors.js";

export function createApp({
  clientOrigin,
  accessTokenSecret,
  isProduction = false,
  databaseConfigured = Boolean(process.env.MONGODB_URI),
}) {
  const app = express();
  const api = express.Router();

  api.get("/health", (_request, response) => {
    const database = databaseConfigured
      ? mongoose.connection.readyState === 1 ? "connected" : "disconnected"
      : "not-configured";
    response.status(database === "disconnected" ? 503 : 200).json({
      success: database !== "disconnected",
      data: {
        status: database === "disconnected" ? "unavailable" : "ok",
        service: "davex-learn-api",
        database,
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.disable("x-powered-by");
  if (isProduction) {
    app.set("trust proxy", 1);
  }
  app.use(helmet());
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || origin === clientOrigin) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true,
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." },
      });
    },
  }));
  api.use("/auth", createAuthRouter({ accessTokenSecret, isProduction, clientOrigin }));
  api.use("/admin", createAdminRouter({ accessTokenSecret, clientOrigin }));
  api.use("/admin/courses", createAdminCoursesRouter({ accessTokenSecret, clientOrigin }));
  api.use("/admin/learning", createAdminLearningRouter({ accessTokenSecret, clientOrigin }));
  api.use("/student/courses", createStudentCoursesRouter({ accessTokenSecret }));
  api.use("/student/learning", createStudentLearningRouter({ accessTokenSecret, clientOrigin }));
  app.use("/api/v1", api);

  app.use((_request, response) => {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "The requested resource was not found." },
    });
  });
  app.use(errorHandler);

  return app;
}
