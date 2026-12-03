import assert from "node:assert/strict";
import { test } from "node:test";
import { getMongoConnectionOptions } from "../src/config/mongoOptions.js";

test("MongoDB connections use IPv4 on Windows and platform defaults elsewhere", () => {
  const options = getMongoConnectionOptions();
  assert.deepEqual(options, process.platform === "win32" ? { family: 4 } : {});
});
