export function assertDevelopmentSeedTarget({ nodeEnv, databaseName, confirmation }) {
  if (nodeEnv !== "development") {
    throw new Error("Development seed data may only be used when NODE_ENV=development.");
  }
  if (!databaseName || !databaseName.endsWith("-dev")) {
    throw new Error("Development seed data requires a MongoDB database name ending in -dev.");
  }
  if (confirmation !== "SEED") {
    throw new Error("Development seed cancelled; enter SEED exactly to continue.");
  }
}
