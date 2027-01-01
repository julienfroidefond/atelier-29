import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

/**
 * Chaque processus de test travaille sur sa propre base SQLite temporaire :
 * les tests manipulent de vraies données sans toucher à data/atelier29.db.
 */
const testId = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const dbPath = path.join(os.tmpdir(), `atelier29-test-${testId}.db`);
const uploadDir = path.join(os.tmpdir(), `atelier29-test-${testId}-uploads`);
process.env.ATELIER29_DB_PATH = dbPath;
process.env.ATELIER29_UPLOAD_DIR = uploadDir;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;

afterAll(async () => {
  try {
    const { closeDb } = await import("@/lib/db");
    await closeDb();
    const fs = await import("node:fs");
    for (const suffix of ["", "-wal", "-shm", "-journal"]) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    }
    fs.rmSync(uploadDir, { recursive: true, force: true });
  } catch {
    // Nettoyage best-effort.
  }
});
