const {
  closeSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} = require("node:fs");
const { setTimeout: delay } = require("node:timers/promises");

// Separate controller throttles shared by all loopback clients. Leave one
// request of headroom below each real production controller limit.
const AUTH_PACING_LIMITS = Object.freeze({
  passwordLogins: 9,
  otpSends: 4,
  adminLogins: 4,
});
const AUTH_PACING_WINDOW_MS = 62_000;
const AUTH_PACING_MAX_WAIT_MS = 65_000;
const keys = Object.keys(AUTH_PACING_LIMITS);

function validBudget(budget) {
  return (
    budget &&
    typeof budget === "object" &&
    Object.keys(budget).length === keys.length &&
    keys.every(
      (key) =>
        Number.isInteger(budget[key]) &&
        budget[key] >= 0 &&
        budget[key] <= AUTH_PACING_LIMITS[key],
    )
  );
}

function initialAuthPacingState() {
  return { version: 1, settled: [], active: null };
}

function readState(stateFile) {
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  if (
    state?.version !== 1 ||
    !Array.isArray(state.settled) ||
    !state.settled.every(
      (row) =>
        Number.isFinite(row.at) && row.at >= 0 && validBudget(row.budget),
    ) ||
    (state.active !== null && !validBudget(state.active))
  )
    throw new Error(
      "Invalid auth pacing state; refusing to reset live budgets",
    );
  return state;
}

function saveState(stateFile, state) {
  const pending = `${stateFile}.${process.pid}.tmp`;
  writeFileSync(pending, JSON.stringify(state), { mode: 0o600 });
  renameSync(pending, stateFile);
}

function processExists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

function lockState(stateFile) {
  const lock = `${stateFile}.lock`;
  let fd;
  try {
    fd = openSync(lock, "wx", 0o600);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(readFileSync(lock, "utf8"));
    // A worker dying during its startup wait can leave this lock. Retain its
    // persisted budget and release only a lock belonging to a known dead PID.
    if (!Number.isSafeInteger(pid) || pid < 1 || processExists(pid))
      throw new Error("Concurrent auth pacing caller; run one mobile worker");
    unlinkSync(lock);
    fd = openSync(lock, "wx", 0o600);
  }
  writeFileSync(fd, String(process.pid));
  closeSync(fd);
  return () => unlinkSync(lock);
}

/**
 * Serial suite, one combined reservation at the start of each journey. Requests
 * can happen at its end, so the active budget never expires while it runs. The
 * next journey closes it at the current time, an upper bound on the previous
 * journey's requests, including a failed worker. Only timestamps and counters
 * are persisted outside workers; no credentials, tokens or HTTP data.
 */
async function reserveAuthBudget({
  stateFile,
  budget,
  now = Date.now,
  sleep = delay,
}) {
  if (!validBudget(budget)) throw new Error("Invalid auth request budget");
  const unlock = lockState(stateFile);
  try {
    const state = readState(stateFile);
    const started = now();
    if (state.active) {
      state.settled.push({ at: started, budget: state.active });
      state.active = null;
      // Save before waiting so another worker can retain this budget after a
      // failure, without closing that previous journey again at a later time.
      saveState(stateFile, state);
    }
    while (true) {
      const timestamp = now();
      if (timestamp < started || timestamp - started > AUTH_PACING_MAX_WAIT_MS)
        throw new Error("Auth pacing exceeded its bounded startup wait");
      state.settled = state.settled.filter(
        (row) => row.at > timestamp - AUTH_PACING_WINDOW_MS,
      );
      const blocked = keys.filter(
        (key) =>
          state.settled.reduce((sum, row) => sum + row.budget[key], 0) +
            budget[key] >
          AUTH_PACING_LIMITS[key],
      );
      if (blocked.length === 0) {
        state.active = { ...budget };
        saveState(stateFile, state);
        return;
      }
      const wait = Math.max(
        ...blocked.map((key) => {
          const oldest = Math.min(
            ...state.settled
              .filter((row) => row.budget[key] > 0)
              .map((row) => row.at),
          );
          return oldest + AUTH_PACING_WINDOW_MS - timestamp;
        }),
      );
      await sleep(wait);
    }
  } finally {
    unlock();
  }
}

// Explicit CommonJS exports work in Playwright-transformed TS and native ESM.
exports.AUTH_PACING_LIMITS = AUTH_PACING_LIMITS;
exports.AUTH_PACING_WINDOW_MS = AUTH_PACING_WINDOW_MS;
exports.AUTH_PACING_MAX_WAIT_MS = AUTH_PACING_MAX_WAIT_MS;
exports.initialAuthPacingState = initialAuthPacingState;
exports.reserveAuthBudget = reserveAuthBudget;
