import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const defaultStorageDirectory = fileURLToPath(new URL("../../private-storage", import.meta.url));
export const MAX_PRIVATE_IMAGE_BYTES = 10 * 1024 * 1024;
const imageTypes = {
  "image/jpeg": { extension: "jpg", signature: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  "image/png": { extension: "png", signature: (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/webp": { extension: "webp", signature: (buffer) => buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" },
};

function storageDirectory() {
  return resolve(process.env.PRIVATE_STORAGE_DIR || defaultStorageDirectory);
}

export function validatePrivateImage(buffer, contentType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 || !imageTypes[contentType]?.signature(buffer)) {
    return "invalid";
  }
  if (buffer.length >= MAX_PRIVATE_IMAGE_BYTES) {
    return "too_large";
  }
  return null;
}

export async function savePrivateImage(buffer, contentType) {
  const imageType = imageTypes[contentType];
  if (!imageType) {
    throw new Error("Image content type is not supported.");
  }
  const storageKey = `${randomUUID()}.${imageType.extension}`;
  const directory = storageDirectory();
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, storageKey), buffer, { flag: "wx", mode: 0o600 });
  return storageKey;
}

export function privateImagePath(storageKey) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(storageKey)) {
    throw new Error("Stored image key is invalid.");
  }
  return join(storageDirectory(), storageKey);
}

export async function removePrivateImage(storageKey) {
  await unlink(privateImagePath(storageKey));
}
