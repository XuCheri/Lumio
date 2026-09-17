import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  AUTH_PACING_WINDOW_MS,
  initialAuthPacingState,
  reserveAuthBudget,
} from "../mobile/auth-pacing.cjs";
import setup from "../mobile/auth-pacing-setup.mjs";

const budget = (passwordLogins = 0, otpSends = 0, adminLogins = 0) => ({
  passwordLogins,
  otpSends,
  adminLogins,
});
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "lumio-auth-pacing-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const stateFile = join(dir, "state.json");
  await writeFile(stateFile, JSON.stringify(initialAuthPacingState()));
  let timestamp = 1_000_000;
  const waits = [];
  return {
    stateFile,
    waits,
    advance: (ms) => (timestamp += ms),
    state: async () => JSON.parse(await readFile(stateFile, "utf8")),
    reserve: (value, extra = {}) =>
      reserveAuthBudget({
        stateFile,
        budget: value,
        now: () => timestamp,
        sleep: async (ms) => {
          waits.push(ms);
          timestamp += ms;
        },
        ...extra,
      }),
  };
}

test("admin budget blocks the fifth journey independently of user and OTP quotas", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 4; i++) await f.reserve(budget(0, 0, 1));
  assert.deepEqual(f.waits, []);
  await f.reserve(budget(0, 0, 1));
  assert.deepEqual(f.waits, [AUTH_PACING_WINDOW_MS]);
  await f.reserve(budget(9, 4));
  assert.equal(f.waits.length, 1);
});

test("late requests remain charged for a full window after the preceding journey ends", async (t) => {
  const f = await fixture(t);
  await f.reserve(budget(9, 4, 4));
  f.advance(180_000); // A long journey could send its final login right now.
  await f.reserve(budget(1, 1, 1));
  assert.deepEqual(f.waits, [AUTH_PACING_WINDOW_MS]);
  assert.deepEqual((await f.state()).active, budget(1, 1, 1));
});

test("new Node worker retains the previous active budget without module memory", async (t) => {
  const f = await fixture(t);
  const moduleUrl = new URL("../mobile/auth-pacing.cjs", import.meta.url).href;
  const source = `import {reserveAuthBudget} from ${JSON.stringify(moduleUrl)};
    await reserveAuthBudget({stateFile:process.argv[1],
      budget:{passwordLogins:9,otpSends:4,adminLogins:4},now:()=>1000000});`;
  const child = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", source, f.stateFile],
    {
      encoding: "utf8",
    },
  );
  assert.equal(child.status, 0, child.stderr);
  await f.reserve(budget(1, 1, 1));
  assert.deepEqual(f.waits, [AUTH_PACING_WINDOW_MS]);
});

test("interrupted startup wait preserves sealed counters and unlocks for the next worker", async (t) => {
  const f = await fixture(t);
  await f.reserve(budget(9));
  await assert.rejects(
    f.reserve(budget(1), {
      sleep: async () => {
        throw new Error("worker stopped");
      },
    }),
    /worker stopped/,
  );
  const state = await f.state();
  assert.equal(state.active, null);
  assert.equal(state.settled[0].budget.passwordLogins, 9);
  f.advance(10_000);
  await f.reserve(budget(1));
  assert.deepEqual(f.waits, [AUTH_PACING_WINDOW_MS - 10_000]);
});

test("concurrent reservations fail closed without overwriting another caller's state", async (t) => {
  const f = await fixture(t);
  await f.reserve(budget(9));
  let release;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  let entered;
  const waiting = new Promise((resolve) => {
    entered = resolve;
  });
  const first = f.reserve(budget(1), {
    sleep: async (ms) => {
      entered();
      await barrier;
      f.advance(ms);
    },
  });
  await waiting;
  await assert.rejects(f.reserve(budget(2)), /Concurrent auth pacing/);
  release();
  await first;
  assert.deepEqual((await f.state()).active, budget(1));
});

test("a dead worker lock is recovered without discarding its active quota", async (t) => {
  const f = await fixture(t);
  await f.reserve(budget(9));
  const child = spawnSync(process.execPath, ["-e", ""], { encoding: "utf8" });
  assert.equal(child.status, 0);
  await writeFile(`${f.stateFile}.lock`, String(child.pid));
  await f.reserve(budget(1));
  assert.deepEqual(f.waits, [AUTH_PACING_WINDOW_MS]);
});

test("invalid budgets and corrupt/missing state never reset the quota", async (t) => {
  const f = await fixture(t);
  for (const value of [
    budget(10),
    budget(0, 5),
    budget(0, 0, 5),
    budget(-1),
    budget(1.5),
  ])
    await assert.rejects(f.reserve(value), /Invalid auth request budget/);
  await writeFile(
    f.stateFile,
    JSON.stringify({ version: 1, settled: [], active: { passwordLogins: 9 } }),
  );
  await assert.rejects(f.reserve(budget(1)), /Invalid auth pacing state/);
  assert.deepEqual(JSON.parse(await readFile(f.stateFile, "utf8")).active, {
    passwordLogins: 9,
  });
  await rm(f.stateFile);
  await assert.rejects(f.reserve(budget(1)), { code: "ENOENT" });
});

test("global setup enforces serial workers, isolates runs, and removes only owned state", async () => {
  await assert.rejects(setup({ workers: 2 }), /exactly one/);
  const cleanupA = await setup({ workers: 1 });
  const a = process.env.LUMIO_E2E_AUTH_PACING_FILE;
  const cleanupB = await setup({ workers: 1 });
  const b = process.env.LUMIO_E2E_AUTH_PACING_FILE;
  try {
    assert.notEqual(a, b);
    assert.deepEqual(
      JSON.parse(await readFile(a, "utf8")),
      initialAuthPacingState(),
    );
    assert.equal((await stat(a)).mode & 0o777, 0o600);
    await cleanupA();
    await assert.rejects(stat(dirname(a)), { code: "ENOENT" });
    assert.equal(process.env.LUMIO_E2E_AUTH_PACING_FILE, b);
    assert.ok(await stat(b));
  } finally {
    await cleanupA();
    await cleanupB();
  }
  await assert.rejects(stat(dirname(b)), { code: "ENOENT" });
  assert.equal(process.env.LUMIO_E2E_AUTH_PACING_FILE, undefined);
});

test("actual Playwright worker loads the TS adapter, setup and helper under the current Node runtime", async (t) => {
  const { fileURLToPath } = await import("node:url");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  await mkdir(join(root, "out"), { recursive: true });
  const directory = await mkdtemp(join(root, "out/auth-pacing-loader-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const setupPath = join(root, "tests/mobile/auth-pacing-setup.mjs");
  const adapterPath = join(root, "tests/mobile/login-pacing.ts");
  const stateMarker = join(directory, "state-path.txt");
  const config = join(directory, "playwright.config.cjs");
  await writeFile(
    config,
    `module.exports = {
    testDir: __dirname, testMatch: 'loader.spec.ts', workers: 1, retries: 0,
    timeout: 10000, reporter: [['list']],
    globalSetup: ${JSON.stringify(setupPath)},
    outputDir: ${JSON.stringify(join(directory, "artifacts"))}
  };`,
  );
  await writeFile(
    join(directory, "loader.spec.ts"),
    `
    import { test, expect } from '@playwright/test';
    import { readFileSync, writeFileSync } from 'node:fs';
    import { reserveAuthRequests } from ${JSON.stringify(adapterPath)};
    test('startup reservation runs in a real Playwright worker', async () => {
      const path = process.env.LUMIO_E2E_AUTH_PACING_FILE!;
      expect(path).toBeTruthy();
      writeFileSync(${JSON.stringify(stateMarker)}, path);
      await reserveAuthRequests(1, 1, 1);
      expect(JSON.parse(readFileSync(path, 'utf8')).active)
        .toEqual({ passwordLogins:1, otpSends:1, adminLogins:1 });
    });
    test('next journey retains and seals prior state', async () => {
      await reserveAuthRequests(1, 1, 1);
      const state = JSON.parse(readFileSync(process.env.LUMIO_E2E_AUTH_PACING_FILE!, 'utf8'));
      expect(state.settled).toHaveLength(1);
      await expect(reserveAuthRequests(1, 0, 0)).rejects.toThrow('one reservation per journey');
    });
  `,
  );
  const child = spawnSync(
    process.execPath,
    [
      join(root, "node_modules/@playwright/test/cli.js"),
      "test",
      "--config",
      config,
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
      },
      timeout: 20_000,
    },
  );
  assert.equal(child.status, 0, `${child.stdout}\n${child.stderr}`);
  assert.match(child.stdout, /2 passed/);
  const stateFile = await readFile(stateMarker, "utf8");
  await assert.rejects(stat(dirname(stateFile)), { code: "ENOENT" });
});
