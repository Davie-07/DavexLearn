import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const defaultStorageDirectory = fileURLToPath(new URL("../../private-storage", import.meta.url));
export const MAX_PRIVATE_PDF_BYTES = 10 * 1024 * 1024;

export function validatePrivatePdf(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return "invalid";
  }
  if (buffer.length >= MAX_PRIVATE_PDF_BYTES) {
    return "too_large";
  }
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return "invalid";
  }
  return null;
}

function storageDirectory() {
  return resolve(process.env.PRIVATE_STORAGE_DIR || defaultStorageDirectory);
}

export async function savePrivatePdf(buffer) {
  const storageKey = `${randomUUID()}.pdf`;
  const directory = storageDirectory();
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, storageKey), buffer, { flag: "wx", mode: 0o600 });
  return storageKey;
}

export function privatePdfPath(storageKey) {
  if (!/^[0-9a-f-]{36}\.pdf$/i.test(storageKey)) {
    throw new Error("Stored material key is invalid.");
  }
  return join(storageDirectory(), storageKey);
}

export async function removePrivatePdf(storageKey) {
  await unlink(privatePdfPath(storageKey));
}
