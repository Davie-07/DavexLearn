import assert from "node:assert/strict";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import { verifyLogoutSessionToken } from "../src/services/authTokens.js";

test("logout accepts an expired but valid access token for session revocation", () => {
  const secret = "test-signing-key-that-is-at-least-thirty-two-bytes";
  const expiredToken = jwt.sign(
    { sid: "session-id", role: "student" },
    secret,
    { subject: "user-id", issuer: "davex-learn", expiresIn: -1 },
  );

  assert.equal(verifyLogoutSessionToken(expiredToken, secret).sid, "session-id");
  assert.equal(verifyLogoutSessionToken(expiredToken, "different-signing-key"), null);
});

test("logout token verification requires a user and session claim", () => {
  const secret = "test-signing-key-that-is-at-least-thirty-two-bytes";
  const tokenWithoutSession = jwt.sign(
    {},
    secret,
    { subject: "user-id", issuer: "davex-learn" },
  );

  assert.equal(verifyLogoutSessionToken(tokenWithoutSession, secret), null);
  assert.equal(verifyLogoutSessionToken("", secret), null);
});
