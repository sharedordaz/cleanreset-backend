import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

// Use a private socket directory and a fresh cluster. Never migrate a developer's database.
export function startLocalPostgres() {
  const dir = mkdtempSync("/tmp/cleanreset-pg-");
  const data = join(dir, "data");
  try {
    execFileSync("initdb", [
      "-D", data, "-U", "postgres", "--auth-local=trust", "--auth-host=reject", "--encoding=UTF8", "--locale=C",
    ]);
    execFileSync("pg_ctl", [
      "-D", data, "-l", join(dir, "postgres.log"), "-o", `-k ${dir} -h ''`, "-w", "start",
    ]);
  } catch (error) {
    // A startup timeout can leave a live server using the data directory.
    if (!existsSync(join(data, "postmaster.pid"))) rmSync(dir, { recursive: true, force: true });
    throw error;
  }

  return {
    url: `postgresql://postgres@localhost/postgres?host=${encodeURIComponent(dir)}`,
    stop() {
      execFileSync("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
