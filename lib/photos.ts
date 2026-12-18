// Trip photos on disk, next to the database: <data>/photos/<trip>/<name>.jpg plus a small <name>.t.jpg.
// Phones shrink them before upload (which also drops the GPS and other metadata), so they stay small.
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { DB_PATH } from "./db";

const ROOT = process.env.PHOTOS_DIR || path.join(DB_PATH === ":memory:" ? process.cwd() : path.dirname(DB_PATH), "photos");
const SAFE = /^\d+\/[a-z0-9_-]{16,40}$/i;

/** A JPEG starts FF D8 FF and ends FF D9; anything else isn't saved. */
export function isJpeg(b: Buffer): boolean {
  return b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

export function savePhoto(tripId: number, full: Buffer, thumb: Buffer): string {
  const file = `${tripId}/${crypto.randomBytes(12).toString("base64url")}`;
  fs.mkdirSync(path.join(ROOT, String(tripId)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, `${file}.jpg`), full);
  fs.writeFileSync(path.join(ROOT, `${file}.t.jpg`), thumb);
  return file;
}

export function photoPath(file: string, small: boolean): string | null {
  if (!SAFE.test(file)) return null;
  return path.join(ROOT, `${file}${small ? ".t" : ""}.jpg`);
}

export function removePhotoFiles(file: string) {
  for (const small of [false, true]) {
    const p = photoPath(file, small);
    if (p) fs.rmSync(p, { force: true });
  }
}
