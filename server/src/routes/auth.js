import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { AuthSession } from "../models/AuthSession.js";
import { User } from "../models/User.js";
import { requireAuth, requireDatabase, requireSameOrigin } from "../middleware/auth.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { verifyLogoutSessionToken } from "../services/authTokens.js";
import { activationSchema, loginSchema, passwordResetSchema } from "../validators/auth.js";

const ACCESS_TTL_MS = 10 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(randomBytes(32).toString("base64url"), 12);

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function readRefreshCookie(request) {
  const value = request.cookies?.davex_refresh;
  if (typeof value !== "string") {
    return null;
  }
  const separator = value.indexOf(".");
  if (separator < 1) {
    return null;
  }
  const sessionId = value.slice(0, separator);
  const secret = value.slice(separator + 1);
  if (!mongoose.isValidObjectId(sessionId) || !/^[A-Za-z0-9_-]{40,60}$/.test(secret)) {
    return null;
  }
  return { sessionId, secret };
}

function cookieOptions({ isProduction, sameSite, path, maxAge }) {
  return {
    httpOnly: true,
    secure: isProduction || sameSite === "none",
    sameSite,
    path,
    maxAge,
  };
}

function setAuthCookies(response, { accessToken, refreshValue, isProduction, sameSite }) {
  response.cookie("davex_access", accessToken, cookieOptions({
    isProduction,
    sameSite,
    path: "/api/v1",
    maxAge: ACCESS_TTL_MS,
  }));
  response.cookie("davex_refresh", refreshValue, cookieOptions({
    isProduction,
    sameSite,
    path: "/api/v1/auth",
    maxAge: REFRESH_TTL_MS,
  }));
}

function clearAuthCookies(response, { isProduction, sameSite }) {
  response.clearCookie("davex_access", cookieOptions({
    isProduction,
    sameSite,
    path: "/api/v1",
  }));
  response.clearCookie("davex_refresh", cookieOptions({
    isProduction,
    sameSite,
    path: "/api/v1/auth",
  }));
}

function createAccessToken(user, sessionId, secret) {
  return jwt.sign(
    { role: user.role, sid: sessionId },
    secret,
    { subject: user.id, issuer: "davex-learn", expiresIn: "10m" },
  );
}

async function createSession(user, secret) {
  const refreshSecret = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);
  const session = await AuthSession.create({
    userId: user.id,
    refreshTokenHash: hashToken(refreshSecret),
    expiresAt,
  });
  return {
    sessionId: session.id,
    refreshValue: `${session.id}.${refreshSecret}`,
    accessToken: createAccessToken(user, session.id, secret),
  };
}

function publicUser(user) {
  return {
    id: user.id,
    role: user.role,
    fullName: user.fullName,
    email: user.email,
    admissionNumber: user.admissionNumber,
  };
}

function userIdentifier(identifier) {
  return identifier.includes("@")
    ? { role: "admin", email: identifier.toLowerCase() }
    : { role: "student", admissionNumber: identifier.toUpperCase() };
}

export function createAuthRouter({ accessTokenSecret, isProduction, clientOrigin }) {
  const router = express.Router();
  const sameSite = process.env.COOKIE_SAME_SITE ?? (isProduction ? "none" : "lax");
  if (!["strict", "lax", "none"].includes(sameSite)) {
    throw new Error("COOKIE_SAME_SITE must be strict, lax, or none.");
  }

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many attempts. Try again later." },
      });
    },
  });

  router.use(requireDatabase);

  router.post("/login", loginLimiter, requireSameOrigin(clientOrigin), asyncHandler(async (request, response) => {
    if (!accessTokenSecret) {
      throw new HttpError(503, "AUTH_UNAVAILABLE", "Authentication is not configured.");
    }

    const { identifier, password } = loginSchema.parse(request.body);
    const user = await User.findOne(userIdentifier(identifier)).select("+passwordHash");
    const validPassword = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

    if (!user || !validPassword || user.status !== "active") {
      throw new HttpError(401, "INVALID_CREDENTIALS", "The sign-in details are invalid.");
    }

    const session = await createSession(user, accessTokenSecret);
    setAuthCookies(response, {
      ...session,
      isProduction,
      sameSite,
    });
    response.json({ success: true, data: { user: publicUser(user) } });
  }));

  router.post("/activate", loginLimiter, requireSameOrigin(clientOrigin), asyncHandler(async (request, response) => {
    if (!accessTokenSecret) {
      throw new HttpError(503, "AUTH_UNAVAILABLE", "Authentication is not configured.");
    }

    const input = activationSchema.parse(request.body);
    const codeHash = hashToken(input.activationCode);
    const user = await User.findOne({
      role: "student",
      admissionNumber: input.admissionNumber,
    }).select("+activationCodeHash +activationExpiresAt");

    const genericError = new HttpError(400, "ACTIVATION_INVALID", "Activation could not be completed.");
    if (
      !user
      || user.status !== "pending_activation"
      || !user.activationCodeHash
      || !user.activationExpiresAt
      || user.activationExpiresAt <= new Date()
    ) {
      throw genericError;
    }

    const expectedHash = Buffer.from(user.activationCodeHash, "hex");
    const providedHash = Buffer.from(codeHash, "hex");
    if (expectedHash.length !== providedHash.length || !timingSafeEqual(expectedHash, providedHash)) {
      throw genericError;
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const activated = await User.findOneAndUpdate(
      {
        _id: user.id,
        role: "student",
        status: "pending_activation",
        activationCodeHash: codeHash,
        activationExpiresAt: { $gt: new Date() },
      },
      {
        $set: { status: "active", passwordHash },
        $unset: { activationCodeHash: 1, activationExpiresAt: 1 },
      },
      { new: true },
    );
    if (!activated) {
      throw genericError;
    }

    const session = await createSession(activated, accessTokenSecret);
    setAuthCookies(response, {
      ...session,
      isProduction,
      sameSite,
    });
    response.status(201).json({ success: true, data: { user: publicUser(activated) } });
  }));

  router.post("/reset-password", loginLimiter, requireSameOrigin(clientOrigin), asyncHandler(async (request, response) => {
    const input = passwordResetSchema.parse(request.body);
    const codeHash = hashToken(input.resetCode);
    const user = await User.findOne({
      role: "student",
      admissionNumber: input.admissionNumber,
      status: "active",
    }).select("+passwordResetCodeHash +passwordResetExpiresAt");

    const genericError = new HttpError(400, "PASSWORD_RESET_INVALID", "Password reset could not be completed.");
    if (
      !user
      || !user.passwordResetCodeHash
      || !user.passwordResetExpiresAt
      || user.passwordResetExpiresAt <= new Date()
    ) {
      throw genericError;
    }

    const expectedHash = Buffer.from(user.passwordResetCodeHash, "hex");
    const providedHash = Buffer.from(codeHash, "hex");
    if (expectedHash.length !== providedHash.length || !timingSafeEqual(expectedHash, providedHash)) {
      throw genericError;
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const reset = await User.updateOne(
      {
        _id: user.id,
        role: "student",
        status: "active",
        passwordResetCodeHash: codeHash,
        passwordResetExpiresAt: { $gt: new Date() },
      },
      {
        $set: { passwordHash },
        $unset: { passwordResetCodeHash: 1, passwordResetExpiresAt: 1 },
      },
    );
    if (reset.modifiedCount !== 1) {
      throw genericError;
    }

    await AuthSession.updateMany(
      { userId: user.id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    response.json({ success: true, data: { passwordReset: true } });
  }));

  router.post("/refresh", requireSameOrigin(clientOrigin), asyncHandler(async (request, response) => {
    if (!accessTokenSecret) {
      throw new HttpError(503, "AUTH_UNAVAILABLE", "Authentication is not configured.");
    }

    const cookie = readRefreshCookie(request);
    if (!cookie) {
      clearAuthCookies(response, { isProduction, sameSite });
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    const now = new Date();
    const session = await AuthSession.findOne({
      _id: cookie.sessionId,
      revokedAt: null,
      expiresAt: { $gt: now },
    });
    const user = session
      ? await User.findById(session.userId).select("role status fullName email admissionNumber")
      : null;
    if (!session || !user || user.status !== "active") {
      clearAuthCookies(response, { isProduction, sameSite });
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    const nextSecret = randomBytes(32).toString("base64url");
    const nextExpiry = new Date(Date.now() + REFRESH_TTL_MS);
    const rotated = await AuthSession.updateOne(
      {
        _id: session.id,
        refreshTokenHash: hashToken(cookie.secret),
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          refreshTokenHash: hashToken(nextSecret),
          expiresAt: nextExpiry,
        },
      },
    );
    if (rotated.modifiedCount !== 1) {
      clearAuthCookies(response, { isProduction, sameSite });
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    const accessToken = createAccessToken(user, session.id, accessTokenSecret);
    setAuthCookies(response, {
      accessToken,
      refreshValue: `${session.id}.${nextSecret}`,
      isProduction,
      sameSite,
    });
    response.json({ success: true, data: { user: publicUser(user) } });
  }));

  router.post("/logout", requireSameOrigin(clientOrigin), asyncHandler(async (request, response) => {
    const cookie = readRefreshCookie(request);
    if (cookie) {
      const currentSession = await AuthSession.findOne({
        _id: cookie.sessionId,
        refreshTokenHash: hashToken(cookie.secret),
        revokedAt: null,
      }).select("userId");

      if (currentSession) {
        await AuthSession.updateOne(
          { _id: currentSession.id, userId: currentSession.userId, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
      } else {
        const claims = verifyLogoutSessionToken(
          request.cookies?.davex_access,
          accessTokenSecret,
        );
        if (claims?.sid === cookie.sessionId) {
          await AuthSession.updateOne(
            { _id: claims.sid, userId: claims.sub, revokedAt: null },
            { $set: { revokedAt: new Date() } },
          );
        }
      }
    }
    clearAuthCookies(response, { isProduction, sameSite });
    response.json({ success: true, data: { loggedOut: true } });
  }));

  router.get("/me", requireAuth(accessTokenSecret), (request, response) => {
    response.json({ success: true, data: { user: publicUser(request.user) } });
  });

  return router;
}
