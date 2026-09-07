import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const entrypoint = resolve("deploy/scripts/api-entrypoint.sh");
function fixture(t, succeedsOn = 1) {
  const directory = mkdtempSync(join(tmpdir(), "lumio-entrypoint-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const counter = join(directory, "attempts");
  const sleepCounter = join(directory, "sleeps");
  const marker = join(directory, "app.json");
  writeFileSync(
    join(directory, "pnpm"),
    `#!/bin/sh
[ "$*" = "exec prisma migrate deploy" ] || exit 99
n=0
[ ! -f "$ATTEMPTS" ] || n=$(cat "$ATTEMPTS")
n=$((n+1))
echo "$n" > "$ATTEMPTS"
[ "$n" -ge "$SUCCEEDS_ON" ]
`,
    { mode: 0o700 },
  );
  writeFileSync(
    join(directory, "sleep"),
    '#!/bin/sh\necho "$1" >> "$SLEEPS"\n',
    { mode: 0o700 },
  );
  return {
    counter,
    sleepCounter,
    marker,
    env: {
      ...process.env,
      PATH: `${directory}:${process.env.PATH}`,
      ATTEMPTS: counter,
      SLEEPS: sleepCounter,
      SUCCEEDS_ON: String(succeedsOn),
    },
  };
}
const app =
  "require('node:fs').writeFileSync(process.argv[1], JSON.stringify({pid:process.pid,args:process.argv.slice(2)}));process.exit(17)";

test("首次迁移成功即 exec 应用，参数和退出码完整保留", (t) => {
  const f = fixture(t);
  const result = spawnSync(
    "sh",
    [entrypoint, process.execPath, "-e", app, f.marker, "value with spaces"],
    { env: f.env, encoding: "utf8" },
  );
  assert.equal(result.status, 17, result.stderr);
  assert.equal(readFileSync(f.counter, "utf8").trim(), "1");
  assert.deepEqual(JSON.parse(readFileSync(f.marker, "utf8")), {
    pid: result.pid,
    args: ["value with spaces"],
  });
});

test("数据库暂时不可用时重试，成功之后只启动一次应用", (t) => {
  const f = fixture(t, 3);
  const result = spawnSync(
    "sh",
    [entrypoint, process.execPath, "-e", app, f.marker],
    { env: f.env, encoding: "utf8" },
  );
  assert.equal(result.status, 17, result.stderr);
  assert.equal(readFileSync(f.counter, "utf8").trim(), "3");
  assert.equal(readFileSync(f.sleepCounter, "utf8"), "3\n3\n");
  assert.equal(JSON.parse(readFileSync(f.marker, "utf8")).pid, result.pid);
});

test("十次迁移均失败时退出，绝不启动 API", (t) => {
  const f = fixture(t, 99);
  const result = spawnSync(
    "sh",
    [entrypoint, process.execPath, "-e", app, f.marker],
    { env: f.env, encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.equal(readFileSync(f.counter, "utf8").trim(), "10");
  assert.equal(
    readFileSync(f.sleepCounter, "utf8").trim().split("\n").length,
    9,
  );
  assert.match(result.stderr, /API startup aborted/);
  assert.throws(() => readFileSync(f.marker), { code: "ENOENT" });
});

test("容器停止信号直接到达应用进程", { timeout: 5000 }, async (t) => {
  const f = fixture(t);
  const child = spawn(
    "sh",
    [
      entrypoint,
      process.execPath,
      "-e",
      "process.on('SIGTERM',()=>process.exit(0));console.log('READY');setInterval(()=>{},1000)",
    ],
    { env: f.env, stdio: ["ignore", "pipe", "pipe"] },
  );
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL");
  });
  child.stdout.on("data", (chunk) => {
    if (chunk.toString().includes("READY")) child.kill("SIGTERM");
  });
  const [code, signal] = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code, signal) => resolve([code, signal]));
  });
  assert.equal(code, 0);
  assert.equal(signal, null);
});
