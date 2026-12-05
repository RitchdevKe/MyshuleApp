// Runs `next dev -p 5000` against the myshule_staging DB (via SSH tunnel on 127.0.0.1:5433).
// Reads DATABASE_URL from the gitignored .env.myshule-staging; process env overrides .env/.env.local.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const line = readFileSync(new URL("../.env.myshule-staging", import.meta.url), "utf8").match(/^DATABASE_URL="?([^"\r\n]+)"?/m);
if (!line || !line[1].includes(":5433/myshule_staging")) { console.error("Refusing: staging DATABASE_URL not found"); process.exit(1); }
const env = { ...process.env, DATABASE_URL: line[1] };
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "5000"], { env, stdio: "inherit", cwd: fileURLToPath(new URL("..", import.meta.url)) });
child.on("exit", (c) => process.exit(c ?? 0));
