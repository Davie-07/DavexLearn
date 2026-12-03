import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { privatePdfPath, removePrivatePdf, savePrivatePdf } from "../src/services/privatePdfStorage.js";
import {
  MAX_PRIVATE_PDF_BYTES,
  validatePrivatePdf,
} from "../src/services/privatePdfStorage.js";
import {
  MAX_PRIVATE_IMAGE_BYTES,
  privateImagePath,
  validatePrivateImage,
} from "../src/services/privateImageStorage.js";

test("private PDF storage uses generated keys and can be removed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "davex-private-pdf-"));
  const previousDirectory = process.env.PRIVATE_STORAGE_DIR;
  process.env.PRIVATE_STORAGE_DIR = directory;
  const contents = Buffer.from("%PDF-1.7\nprivate test");

  try {
    const storageKey = await savePrivatePdf(contents);
    const path = privatePdfPath(storageKey);

    assert.match(storageKey, /^[0-9a-f-]{36}\.pdf$/i);
    assert.equal(await readFile(path, "utf8"), contents.toString("utf8"));
    await removePrivatePdf(storageKey);
    await assert.rejects(readFile(path), { code: "ENOENT" });
    assert.throws(() => privatePdfPath("../private.pdf"), /key is invalid/);
  } finally {
    if (previousDirectory === undefined) {
      delete process.env.PRIVATE_STORAGE_DIR;
    } else {
      process.env.PRIVATE_STORAGE_DIR = previousDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("PDF upload validation enforces the signature and strict under-10-MB limit", () => {
  const valid = Buffer.alloc(MAX_PRIVATE_PDF_BYTES - 1);
  valid.write("%PDF-");
  const tooLarge = Buffer.alloc(MAX_PRIVATE_PDF_BYTES);
  tooLarge.write("%PDF-");

  assert.equal(validatePrivatePdf(valid), null);
  assert.equal(validatePrivatePdf(tooLarge), "too_large");
  assert.equal(validatePrivatePdf(Buffer.from("not a pdf")), "invalid");
  assert.equal(validatePrivatePdf(Buffer.from("%PD")), "invalid");
  assert.equal(validatePrivatePdf(undefined), "invalid");
});

test("project image validation accepts only supported image signatures and stays under 10 MB", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const webp = Buffer.from("RIFF0000WEBP", "ascii");
  const tooLargePng = Buffer.alloc(MAX_PRIVATE_IMAGE_BYTES);
  png.copy(tooLargePng);

  assert.equal(validatePrivateImage(png, "image/png"), null);
  assert.equal(validatePrivateImage(jpeg, "image/jpeg"), null);
  assert.equal(validatePrivateImage(webp, "image/webp"), null);
  assert.equal(validatePrivateImage(png, "image/svg+xml"), "invalid");
  assert.equal(validatePrivateImage(Buffer.from("not an image"), "image/png"), "invalid");
  assert.equal(validatePrivateImage(tooLargePng, "image/png"), "too_large");
  assert.throws(() => privateImagePath("../submission.png"), /key is invalid/);
});
