import { test } from "@playwright/test";
import { AUTH_PACING_MAX_WAIT_MS, reserveAuthBudget } from "./auth-pacing.cjs";

const reservedJourneys = new WeakSet<object>();

export async function reservePasswordLogins(count: number): Promise<void> {
  return reserveAuthRequests(count, 0);
}

/** Reserve the entire journey once, before requests or race barriers are started. */
export async function reserveAuthRequests(
  passwordLogins: number,
  otpSends: number,
  adminLogins = 0,
): Promise<void> {
  const info = test.info();
  if (info.config.workers !== 1)
    throw new Error("Auth pacing requires exactly one Playwright worker");
  if (reservedJourneys.has(info))
    throw new Error(
      "Combine all auth budgets into one reservation per journey",
    );
  const stateFile = process.env.LUMIO_E2E_AUTH_PACING_FILE;
  if (!stateFile) throw new Error("Missing mobile auth pacing global setup");
  reservedJourneys.add(info);

  // Keep the original journey timeout available. This only adds actual startup
  // pacing time, without extending any expect/race deadline in the case.
  const timeout = info.timeout;
  const started = performance.now();
  info.setTimeout(timeout + AUTH_PACING_MAX_WAIT_MS);
  try {
    await reserveAuthBudget({
      stateFile,
      budget: { passwordLogins, otpSends, adminLogins },
    });
  } finally {
    info.setTimeout(timeout + Math.ceil(performance.now() - started));
  }
}
