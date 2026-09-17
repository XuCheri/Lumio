import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initialAuthPacingState } from "./auth-pacing.cjs";

export default async function authPacingSetup(config) {
  if (config.workers !== 1)
    throw new Error(
      "Mobile auth pacing requires exactly one Playwright worker",
    );
  // Each config owns its API (reuseExistingServer:false). Never adopt state from
  // another run. Playwright passes this path to replacement workers via env.
  const directory = await mkdtemp(join(tmpdir(), "lumio-mobile-auth-"));
  const stateFile = join(directory, "pacing.json");
  try {
    await writeFile(stateFile, JSON.stringify(initialAuthPacingState()), {
      mode: 0o600,
    });
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
  process.env.LUMIO_E2E_AUTH_PACING_FILE = stateFile;
  return async () => {
    await rm(directory, { recursive: true, force: true });
    if (process.env.LUMIO_E2E_AUTH_PACING_FILE === stateFile)
      delete process.env.LUMIO_E2E_AUTH_PACING_FILE;
  };
}
