import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function readOwner(file) {
  try {
    return Number(fs.readFileSync(file, "utf8"));
  } catch {
    return 0;
  }
}

/** Runs `work` while no other process holds `file`. A lock left by a dead process is taken over. */
export async function withLock(file, work) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let waiting = false; ;) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: "wx" });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") {
        throw error;
      }
    }
    const owner = readOwner(file);
    if (owner && !isRunning(owner)) {
      fs.rmSync(file, { force: true });
      continue;
    }
    if (!waiting) {
      console.log(`[prepare:ui] waiting for process ${owner || "?"}, which is already preparing`);
      waiting = true;
    }
    await delay(500);
  }
  try {
    return await work();
  } finally {
    fs.rmSync(file, { force: true });
  }
}
