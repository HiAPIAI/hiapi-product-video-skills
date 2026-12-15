import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const cli = fileURLToPath(new URL("../scripts/run-ugc-seedance.mjs", import.meta.url));

test("UGC uses one API origin for submission and polling, including resumed tasks", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "hiapi-ugc-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const lib = join(dir, "scripts", "lib");
  await mkdir(lib, { recursive: true });
  const brief = await readFile(new URL("../assets/ugc-brief.example.json", import.meta.url), "utf8");
  const path = join(dir, "brief.json");
  await writeFile(path, brief.replaceAll("example.com", "media.example.org"));
  await writeFile(join(lib, "seedance-2-video.mjs"), `
    export const buildVideoPayload = () => ({ input: {} });
    export const resolveConfig = (env = process.env) => ({ baseUrl: env.HIAPI_BASE_URL || "legacy" });
    export const generateVideo = (opts, config = resolveConfig()) => ({ taskId: config.baseUrl });
    export const waitForVideo = (id, config = resolveConfig()) => ({ videoUrl: config.baseUrl });
    export const saveVideoOutput = () => null;
  `);
  for (const origin of ["", "https://proxy.example"]) {
    const env = { HIAPI_SEEDANCE_SKILL_DIR: dir };
    if (origin) env.HIAPI_BASE_URL = origin;
    const expected = origin || "https://api.hiapi.sh";
    for (const args of [[], ["--resume-task-id", "existing"]]) {
      const { stdout } = await run(process.execPath, [cli, path, ...args], { env });
      const result = JSON.parse(stdout);
      assert.equal(result.taskId, args.length ? "existing" : expected);
      assert.equal(result.outputs[0].value, expected);
    }
  }
});
