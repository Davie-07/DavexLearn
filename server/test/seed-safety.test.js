import assert from "node:assert/strict";
import { test } from "node:test";
import { assertDevelopmentSeedTarget } from "../src/utils/seedSafety.js";

test("development seeding requires development mode, a dev database, and explicit confirmation", () => {
  assert.doesNotThrow(() => assertDevelopmentSeedTarget({
    nodeEnv: "development",
    databaseName: "davex-learn-dev",
    confirmation: "SEED",
  }));
  assert.throws(() => assertDevelopmentSeedTarget({
    nodeEnv: "production",
    databaseName: "davex-learn-dev",
    confirmation: "SEED",
  }));
  assert.throws(() => assertDevelopmentSeedTarget({
    nodeEnv: "development",
    databaseName: "davex-learn",
    confirmation: "SEED",
  }));
  assert.throws(() => assertDevelopmentSeedTarget({
    nodeEnv: "development",
    databaseName: "davex-learn-dev",
    confirmation: "yes",
  }));
});
