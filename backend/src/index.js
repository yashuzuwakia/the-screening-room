import { createApp } from "./app.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { prisma } from "./lib/prisma.js";
import { requestPrivacyCleanup } from "./services/privacyService.js";

const app = createApp();

async function prepareSearch() {
  const run = promisify(execFile);
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const script = "src/indexPlots.js";
  let stage = "Gemini check";
  try {
    await run(process.execPath, [script, "--check"], { cwd });
    console.log("[search] Gemini embedding and ranking verified");
    stage = "pgvector setup";
    await run(process.execPath, ["node_modules/prisma/build/index.js", "db", "execute",
      "--schema", "prisma/schema.prisma", "--file", "prisma/plot.sql"], { cwd });
    stage = "catalog indexing";
    const result = await run(process.execPath, [script], { cwd });
    console.log("[search]", result.stdout.trim());
  } catch (error) {
    console.warn("[search]", stage, "failed", error.stderr?.match(/Gemini HTTP \d+|P\d{4}/)?.[0] ?? error.code);
  }
}

async function start() {
  try {
    await prisma.$connect();
    console.log("[db] connected");
  } catch (error) {
    console.error("[db] Could not connect. Start Postgres: docker compose up -d");
    console.error(error.message);
    process.exit(1);
  }

  app.listen(config.port, () => {
    console.log(`[api] http://localhost:${config.port}`);
    console.log(`[api] health → http://localhost:${config.port}/api/health`);
  });
  void requestPrivacyCleanup();
  if (process.env.RENDER === "true" && process.env.GEMINI_API_KEY) void prepareSearch();
  setInterval(requestPrivacyCleanup, 60 * 60 * 1000).unref();
}

start();
