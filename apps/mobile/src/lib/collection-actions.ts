import { SessionChangedError } from "./auth-client";

export type CollectionScope = { userId: string | null; epoch: number };
export function sameCollectionScope(a: CollectionScope, b: CollectionScope) {
  return !!a.userId && a.userId === b.userId && a.epoch === b.epoch;
}
/** An old account response cannot repopulate the cache after logout/login. */
export async function runCollectionWrite<T>(
  expected: CollectionScope,
  current: () => CollectionScope,
  write: () => Promise<T>,
  commit: (value: T) => void,
): Promise<T> {
  if (!sameCollectionScope(expected, current()))
    throw new SessionChangedError();
  const result = await write();
  if (!sameCollectionScope(expected, current()))
    throw new SessionChangedError();
  commit(result);
  return result;
}

/** Scope user-visible browse feedback to the latest request on the active pool. */
export function createCollectionViewRequests() {
  let generation = 0;
  return {
    invalidate() {
      generation++;
    },
    begin(poolId: string, scope: CollectionScope) {
      const ticket = ++generation;
      return {
        isCurrent(currentPoolId: string | undefined, current: CollectionScope) {
          return (
            ticket === generation &&
            poolId === currentPoolId &&
            sameCollectionScope(scope, current)
          );
        },
      };
    },
  };
}

export type CollectionFavoriteAttempt = {
  poolId: string;
  favorite: boolean;
  scope: CollectionScope;
};
export type CollectionMutationState = {
  attempt: CollectionFavoriteAttempt | null;
  busy: boolean;
  error: string;
};
const emptyMutation: CollectionMutationState = {
  attempt: null,
  busy: false,
  error: "",
};
export function visibleCollectionMutation(
  state: CollectionMutationState,
  scope: CollectionScope,
  poolId?: string,
): CollectionMutationState {
  return state.attempt &&
    sameCollectionScope(state.attempt.scope, scope) &&
    (!poolId || state.attempt.poolId === poolId)
    ? state
    : emptyMutation;
}
/** Always settle the matching request, even if its pool is no longer visible. */
export function settleCollectionMutation(
  state: CollectionMutationState,
  attempt: CollectionFavoriteAttempt,
  scope: CollectionScope,
  error: string | null,
): CollectionMutationState {
  if (state.attempt !== attempt) return state;
  if (!sameCollectionScope(attempt.scope, scope) || error === null)
    return emptyMutation;
  return { attempt, busy: false, error };
}
