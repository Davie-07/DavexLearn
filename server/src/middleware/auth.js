import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { AuthSession } from "../models/AuthSession.js";
import { User } from "../models/User.js";
import { asyncHandler, HttpError } from "./errors.js";

export function requireDatabase(_request, _response, next) {
  if (mongoose.connection.readyState !== 1) {
    next(new HttpError(503, "DATABASE_UNAVAILABLE", "The service is temporarily unavailable."));
    return;
  }
  next();
}

export function requireAuth(accessTokenSecret) {
  return asyncHandler(async (request, _response, next) => {
    if (!accessTokenSecret) {
      throw new HttpError(503, "AUTH_UNAVAILABLE", "Authentication is not configured.");
    }

    const token = request.cookies?.davex_access;
    if (!token) {
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    let claims;
    try {
      claims = jwt.verify(token, accessTokenSecret, { issuer: "davex-learn" });
    } catch {
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    if (
      typeof claims !== "object"
      || typeof claims.sub !== "string"
      || typeof claims.sid !== "string"
    ) {
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    const session = await AuthSession.findOne({
      _id: claims.sid,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });
    if (!session) {
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    const user = await User.findById(claims.sub).select("role status fullName email admissionNumber");
    if (!user || user.status !== "active" || user.role !== claims.role) {
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    }

    request.auth = {
      userId: user.id,
      sessionId: session.id,
      role: user.role,
    };
    request.user = user;
    next();
  });
}

export function requireRole(role) {
  return (request, _response, next) => {
    if (request.auth?.role !== role) {
      next(new HttpError(403, "FORBIDDEN", "You are not allowed to perform this action."));
      return;
    }
    next();
  };
}

export function requireSameOrigin(clientOrigin) {
  return (request, _response, next) => {
    if (request.get("origin") !== clientOrigin) {
      next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed."));
      return;
    }
    next();
  };
}
