import { describe, expect, it, vi } from "vitest";
import {
  runCollectionWrite,
  createCollectionViewRequests,
  settleCollectionMutation,
  visibleCollectionMutation,
  type CollectionFavoriteAttempt,
  type CollectionMutationState,
  type CollectionScope,
} from "./collection-actions";
import { SessionChangedError } from "./auth-client";
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
describe("collection response account isolation", () => {
  it.each([
    { userId: null, epoch: 2 },
    { userId: "B", epoch: 2 },
    { userId: "A", epoch: 2 },
  ])("rejects late results after logout/relogin: %j", async (next) => {
    const expected = { userId: "A", epoch: 1 };
    let current: CollectionScope = expected;
    const response = deferred<{ favorite: boolean }>(),
      commit = vi.fn();
    const operation = runCollectionWrite(
      expected,
      () => current,
      () => response.promise,
      commit,
    );
    const rejected =
      expect(operation).rejects.toBeInstanceOf(SessionChangedError);
    current = next;
    response.resolve({ favorite: true });
    await rejected;
    expect(commit).not.toHaveBeenCalled();
  });
  it("checks the account again before starting a queued mutation", async () => {
    const write = vi.fn();
    await expect(
      runCollectionWrite(
        { userId: "A", epoch: 1 },
        () => ({ userId: "B", epoch: 2 }),
        write,
        vi.fn(),
      ),
    ).rejects.toBeInstanceOf(SessionChangedError);
    expect(write).not.toHaveBeenCalled();
  });
  it("does not apply optimistic success when the response was lost, and retries the same target", async () => {
    const scope = { userId: "A", epoch: 1 },
      commit = vi.fn();
    const targets: boolean[] = [];
    let favorite = false,
      loseResponse = true;
    const target = true;
    const write = async () => {
      targets.push(target);
      favorite = target;
      if (loseResponse) throw new Error("response lost");
      return { favorite };
    };
    await expect(
      runCollectionWrite(scope, () => scope, write, commit),
    ).rejects.toThrow("response lost");
    expect(commit).not.toHaveBeenCalled();
    loseResponse = false;
    await runCollectionWrite(scope, () => scope, write, commit);
    expect(targets).toEqual([true, true]);
    expect(commit).toHaveBeenCalledWith({ favorite: true });
  });
});

describe("browse feedback follows the current route and request", () => {
  it.each([true, false])(
    "ignores late A completion after B settles (A succeeds: %s)",
    async (aSucceeds) => {
      const requests = createCollectionViewRequests();
      const scope = { userId: "account", epoch: 1 };
      let currentPool = "A";
      let error: string | null = null;
      const a = deferred<boolean>(),
        b = deferred<boolean>();
      async function record(poolId: string, response: Promise<boolean>) {
        const request = requests.begin(poolId, scope);
        try {
          if (!(await response)) throw new Error(`${poolId} failed`);
          if (request.isCurrent(currentPool, scope)) error = null;
        } catch (failure) {
          if (request.isCurrent(currentPool, scope))
            error = (failure as Error).message;
        }
      }
      const first = record("A", a.promise);
      requests.invalidate();
      currentPool = "B";
      const second = record("B", b.promise);
      b.resolve(!aSucceeds);
      await second;
      expect(error).toBe(aSucceeds ? "B failed" : null);
      a.resolve(aSucceeds);
      await first;
      expect(error).toBe(aSucceeds ? "B failed" : null);
    },
  );
  it("ignores old retries on the same pool and requests invalidated by blur", () => {
    const requests = createCollectionViewRequests();
    const scope = { userId: "account", epoch: 1 };
    const old = requests.begin("pool", scope);
    const current = requests.begin("pool", scope);
    expect(old.isCurrent("pool", scope)).toBe(false);
    expect(current.isCurrent("pool", scope)).toBe(true);
    requests.invalidate();
    expect(current.isCurrent("pool", scope)).toBe(false);
  });
});

describe("favorite completion settles a hidden pool without corrupting a new request", () => {
  it.each([true, false])(
    "A → B → A has no stuck busy after A completes (success: %s)",
    async (success) => {
      const scope = { userId: "account", epoch: 1 };
      const attempt: CollectionFavoriteAttempt = {
        poolId: "A",
        favorite: true,
        scope,
      };
      let state: CollectionMutationState = { attempt, busy: true, error: "" };
      let pool = "A";
      const response = deferred<boolean>();
      const operation = (async () => {
        const saved = await response.promise;
        state = settleCollectionMutation(
          state,
          attempt,
          scope,
          saved ? null : "response lost",
        );
      })();
      expect(visibleCollectionMutation(state, scope, pool).busy).toBe(true);
      pool = "B";
      expect(visibleCollectionMutation(state, scope, pool).busy).toBe(false);
      response.resolve(success);
      await operation;
      expect(visibleCollectionMutation(state, scope, pool).error).toBe("");
      pool = "A";
      const returned = visibleCollectionMutation(state, scope, pool);
      expect(returned.busy).toBe(false);
      if (success) {
        expect(returned.attempt).toBeNull();
        expect(returned.error).toBe("");
      } else {
        expect(returned.attempt).toBe(attempt);
        expect(returned.attempt?.favorite).toBe(true);
        expect(returned.error).toBe("response lost");
        state = settleCollectionMutation(
          { ...returned, busy: true },
          attempt,
          scope,
          null,
        );
        expect(
          visibleCollectionMutation(state, scope, pool).attempt,
        ).toBeNull();
      }
    },
  );
  it.each([null, "late failure"])(
    "an old result does not clear a replacement attempt: %s",
    async (failure) => {
      const scope = { userId: "account", epoch: 1 };
      const old: CollectionFavoriteAttempt = {
        poolId: "A",
        favorite: true,
        scope,
      };
      const response = deferred<null | string>();
      let state: CollectionMutationState = {
        attempt: old,
        busy: true,
        error: "",
      };
      const operation = response.promise.then((error) => {
        state = settleCollectionMutation(state, old, scope, error);
      });
      const newer: CollectionFavoriteAttempt = {
        poolId: "B",
        favorite: false,
        scope,
      };
      const latest = { attempt: newer, busy: true, error: "" };
      state = latest;
      response.resolve(failure);
      await operation;
      expect(state).toBe(latest);
    },
  );
  it("an old account cannot clear a new account's request, even for the same pool", () => {
    const scopeA = { userId: "A", epoch: 1 },
      scopeB = { userId: "B", epoch: 2 };
    const old: CollectionFavoriteAttempt = {
      poolId: "pool",
      favorite: true,
      scope: scopeA,
    };
    const newer: CollectionFavoriteAttempt = {
      poolId: "pool",
      favorite: false,
      scope: scopeB,
    };
    const state = { attempt: newer, busy: true, error: "" };
    expect(settleCollectionMutation(state, old, scopeB, null)).toBe(state);
    expect(settleCollectionMutation(state, old, scopeB, "late failure")).toBe(
      state,
    );
  });
});
