import jwt from "jsonwebtoken";

export function verifyLogoutSessionToken(token, secret) {
  if (!token || !secret) {
    return null;
  }

  try {
    const claims = jwt.verify(token, secret, {
      issuer: "davex-learn",
      ignoreExpiration: true,
    });
    if (
      typeof claims === "object"
      && claims !== null
      && typeof claims.sid === "string"
      && typeof claims.sub === "string"
    ) {
      return claims;
    }
  } catch {
    return null;
  }

  return null;
}
