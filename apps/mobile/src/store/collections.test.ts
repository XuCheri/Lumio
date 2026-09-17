import { beforeEach, describe, expect, it, vi } from "vitest";
const deps = vi.hoisted(() => ({
  real: true,
  read: vi.fn(),
  write: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/http", () => ({
  get USE_REAL_API() {
    return deps.real;
  },
}));
vi.mock("@/lib/storage", () => ({
  appStorage: {
    getItem: deps.read,
    setItem: deps.write,
    removeItem: deps.remove,
  },
}));
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  deps.real = true;
});
describe("legacy device collections stay outside real accounts", () => {
  it("does not hydrate, overwrite or erase the unowned legacy key in real mode", async () => {
    deps.read.mockReturnValue(
      JSON.stringify({
        version: 1,
        state: { favorites: ["legacy-private"], browsed: ["legacy-view"] },
      }),
    );
    const { useCollections } = await import("./collections");
    await useCollections.persist.rehydrate();
    useCollections.getState().toggleFavorite("other-account-pool");
    useCollections.getState().recordView("other-account-view");
    expect(useCollections.getState().favorites).toEqual([]);
    expect(useCollections.getState().browsed).toEqual([]);
    expect(deps.read).not.toHaveBeenCalled();
    expect(deps.write).not.toHaveBeenCalled();
    expect(deps.remove).not.toHaveBeenCalled();
  });
  it("keeps preview mode local, deduplicated and limited to fifty visits", async () => {
    deps.real = false;
    deps.read.mockReturnValue(
      JSON.stringify({
        version: 1,
        state: { favorites: ["legacy"], browsed: [] },
      }),
    );
    const { useCollections } = await import("./collections");
    await useCollections.persist.rehydrate();
    expect(useCollections.getState().favorites).toEqual(["legacy"]);
    useCollections.getState().toggleFavorite("legacy");
    expect(useCollections.getState().favorites).toEqual([]);
    for (let i = 0; i < 60; i++)
      useCollections.getState().recordView(`pool-${i}`);
    useCollections.getState().recordView("pool-20");
    expect(useCollections.getState().browsed).toHaveLength(50);
    expect(useCollections.getState().browsed[0]).toBe("pool-20");
    expect(deps.write).toHaveBeenCalled();
  });
});
