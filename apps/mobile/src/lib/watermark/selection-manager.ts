import { fitImage, type PickedImage } from "./image-data";
import { readSelectionImage } from "./selection-context";
import { SELECTION_MAX_BYTES } from "./selection-file-storage";

export type SelectionIntent = {
  id: string;
  accountId: string;
  route: string;
  target: string;
  maxLong: number;
  context: unknown;
  createdAt: number;
};
export type SelectionAsset = {
  uri: string;
  width: number;
  height: number;
  mimeType?: string | null;
  fileName?: string | null;
};
export type SelectionResult = {
  canceled?: boolean;
  assets?: SelectionAsset[] | null;
  message?: string;
  code?: string;
};
export type SelectionRecord = SelectionIntent & {
  phase: "waiting" | "asset" | "ready";
  asset?: SelectionAsset;
  image?: PickedImage | null;
  error?: string;
};

const KEY = "lumio-image-selection-v1";
const MAX_BYTES = SELECTION_MAX_BYTES;
const MAX_AGE = 30 * 60 * 1000;
type Storage = {
  getItem(key: string): unknown;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
};

function readAsset(value: unknown): SelectionAsset {
  if (!value || typeof value !== "object")
    throw new Error("选中的图片已失效，请重新选择");
  const asset = value as SelectionAsset;
  if (
    typeof asset.uri !== "string" ||
    asset.uri.length > 8192 ||
    !/^(file:\/\/\/|content:\/\/[^/]+\/)/.test(asset.uri) ||
    /[\u0000-\u001f]/.test(asset.uri) ||
    !Number.isInteger(asset.width) ||
    !Number.isInteger(asset.height) ||
    (asset.mimeType != null &&
      (typeof asset.mimeType !== "string" || asset.mimeType.length > 200)) ||
    (asset.fileName != null &&
      (typeof asset.fileName !== "string" || asset.fileName.length > 1000))
  )
    throw new Error("选中的图片已失效，请重新选择");
  fitImage(asset.width, asset.height);
  return {
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    mimeType: asset.mimeType,
    fileName: asset.fileName,
  };
}

/** One OS picker, one account and one destination. No uploads or exports happen here. */
export function createSelectionManager(options: {
  storage: Storage;
  launch(): Promise<SelectionResult>;
  pending(): Promise<SelectionResult | null>;
  normalize(asset: SelectionAsset, maxLong: number): Promise<PickedImage>;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  let record: SelectionRecord | null = null;
  let account: string | null | undefined;
  let generation = 0;
  let revision = 0;
  let busy = false;
  // The OS picker is shared across accounts, even if its original record is discarded.
  let launchInFlight: Promise<SelectionResult> | undefined;
  let processing:
    | { id: string; ticket: number; task: Promise<void> }
    | undefined;
  let hydration: Promise<void> | undefined;
  let recovery: { requested: boolean; task: Promise<void> } | undefined;
  let writes: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const emit = () => {
    revision++;
    listeners.forEach((fn) => fn());
  };
  const enqueue = (action: () => unknown) => {
    const next = writes.then(action);
    writes = next.catch(() => {});
    return next;
  };
  const current = (id: string, ticket: number) =>
    generation === ticket && record?.id === id && record.accountId === account;
  function valid(value: unknown): value is SelectionRecord {
    if (!value || typeof value !== "object") return false;
    const r = value as SelectionRecord;
    try {
      if (r.phase === "ready") readSelectionImage(r.image);
      if (r.phase === "asset") readAsset(r.asset);
    } catch {
      return false;
    }
    return (
      typeof r.id === "string" &&
      r.id.length <= 100 &&
      typeof r.accountId === "string" &&
      r.accountId.length <= 100 &&
      typeof r.route === "string" &&
      r.route.length <= 2000 &&
      (r.route === "/profile/edit" ||
        /^\/watermark\/(apply|product-apply|editor)(\?|$)/.test(r.route)) &&
      typeof r.target === "string" &&
      r.target.length <= 200 &&
      (r.route === "/profile/edit"
        ? r.target === "avatar"
        : /^\/watermark\/(apply|product-apply)(\?|$)/.test(r.route)
          ? /^(base|logo:.+)$/.test(r.target)
          : ["base", "image", "paint"].includes(r.target)) &&
      Number.isInteger(r.maxLong) &&
      r.maxLong > 0 &&
      r.maxLong <= 4096 &&
      Number.isFinite(r.createdAt) &&
      now() >= r.createdAt &&
      now() - r.createdAt <= MAX_AGE &&
      ["waiting", "asset", "ready"].includes(r.phase)
    );
  }
  async function put(next: SelectionRecord, ticket: number) {
    const raw = JSON.stringify(next);
    if (raw.length > MAX_BYTES)
      throw new Error("当前编辑内容太大，请先保存流程后再选择图片");
    await enqueue(() =>
      current(next.id, ticket) ? options.storage.setItem(KEY, raw) : undefined,
    );
    if (!current(next.id, ticket)) return false;
    record = next;
    emit();
    return true;
  }
  async function finish(id: string, ticket: number, result: SelectionResult) {
    if (!current(id, ticket) || record!.phase === "ready") return;
    if (record!.phase === "asset") return normalize(id, ticket);
    if (result.code)
      throw new Error(result.message || "图片读取失败，请重新选择");
    if (result.canceled || !result.assets?.length) {
      await put({ ...record!, phase: "ready", image: null }, ticket);
      return;
    }
    // Store only the granted file descriptor. Never persist EXIF or the entire OS response.
    const asset = readAsset(result.assets[0]);
    if (!(await put({ ...record!, phase: "asset", asset }, ticket))) return;
    await normalize(id, ticket);
  }
  async function normalize(id: string, ticket: number) {
    if (processing?.id === id && processing.ticket === ticket)
      return processing.task;
    if (!current(id, ticket) || record!.phase !== "asset") return;
    const input = record!;
    const job = {
      id,
      ticket,
      task: Promise.resolve().then(async () => {
        const image = readSelectionImage(
          await options.normalize(readAsset(input.asset), input.maxLong),
        );
        if (!image) throw new Error("图片处理失败，请重新选择");
        if (current(id, ticket))
          await put(
            { ...record!, asset: undefined, phase: "ready", image },
            ticket,
          );
      }),
    };
    processing = job;
    try {
      await job.task;
    } finally {
      if (processing === job) processing = undefined;
    }
  }
  async function failed(id: string, ticket: number, error: unknown) {
    if (!current(id, ticket) || record!.phase === "ready") return;
    const next: SelectionRecord = {
      ...record!,
      asset: undefined,
      phase: "ready",
      image: null,
      error:
        error instanceof Error ? error.message : "选图失败，请重新选择图片",
    };
    // If persistence itself failed, the current screen still gets an actionable error.
    try {
      await put(next, ticket);
    } catch {
      if (current(id, ticket)) {
        record = next;
        emit();
      }
    }
  }
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getRevision: () => revision,
    peek: () => record,
    async bind(accountId: string | null) {
      if (account !== accountId) {
        account = accountId;
        generation++;
        busy = false;
        record = null;
        hydration = undefined;
        emit();
      }
      if (hydration) return hydration;
      const ticket = generation;
      hydration = (async () => {
        try {
          await writes;
          const raw = await options.storage.getItem(KEY);
          if (ticket !== generation) return;
          const saved =
            typeof raw === "string" && raw.length <= MAX_BYTES
              ? JSON.parse(raw)
              : null;
          if (valid(saved) && saved.accountId === account && account)
            record = saved;
          else
            await enqueue(() =>
              ticket === generation
                ? options.storage.removeItem(KEY)
                : undefined,
            );
        } catch {
          // Corrupt or inaccessible storage never supplies a different account's selection.
          await enqueue(() =>
            ticket === generation ? options.storage.removeItem(KEY) : undefined,
          ).catch(() => {});
        }
        if (ticket === generation) emit();
      })();
      return hydration;
    },
    async recover() {
      await hydration;
      if (recovery) {
        // A native result can arrive after the in-flight get-and-clear read
        // already saw null. Joining its Promise alone would lose that signal.
        recovery.requested = true;
        return recovery.task;
      }
      const job = { requested: false, task: Promise.resolve() };
      recovery = job;
      job.task = Promise.resolve().then(async () => {
        try {
          do {
            job.requested = false;
            const ticket = generation;
            const id = record?.id;
            try {
              const result = await options.pending();
              if (!id || !current(id, ticket)) continue;
              if (!valid(record)) {
                this.discard(id);
                continue;
              }
              if (record?.phase === "asset") await normalize(id, ticket);
              else if (record?.phase === "waiting" && result)
                await finish(id, ticket, result);
            } catch (error) {
              if (id) await failed(id, ticket, error);
            }
            // Only another explicit notification requests a further read.
            // Null is neither cancellation nor a reason to poll indefinitely.
          } while (job.requested);
        } finally {
          // Clear synchronously before publishing completion: a notification
          // arriving after this pass must start a new task, not join a done one.
          if (recovery === job) recovery = undefined;
        }
      });
      return job.task;
    },
    async select(intent: SelectionIntent) {
      await hydration;
      if (busy || launchInFlight)
        throw new Error("上次选图尚未结束，请关闭系统选图后重试");
      // OS fallback results carry no JS account or intent ID. Drain the previous
      // result before installing a new destination, including immediately after login.
      await this.recover();
      if (busy || launchInFlight)
        throw new Error("上次选图尚未结束，请关闭系统选图后重试");
      if (
        !account ||
        account !== intent.accountId ||
        !valid({ ...intent, phase: "waiting" })
      )
        throw new Error("登录状态或选图页面已变化，请重新操作");
      busy = true;
      const ticket = generation;
      record = { ...intent, phase: "waiting" };
      try {
        if (!(await put(record, ticket))) return;
        const launched = options.launch();
        launchInFlight = launched;
        let result: SelectionResult;
        try {
          result = await launched;
        } finally {
          if (launchInFlight === launched) launchInFlight = undefined;
        }
        await finish(intent.id, ticket, result);
      } catch (error) {
        await failed(intent.id, ticket, error);
      } finally {
        if (current(intent.id, ticket)) busy = false;
      }
    },
    take(accountId: string, route: string) {
      if (
        record?.phase !== "ready" ||
        record.accountId !== accountId ||
        record.route !== route
      )
        return null;
      const id = record.id;
      if (!valid(record)) {
        this.discard(id);
        return null;
      }
      const result = record;
      this.discard(result.id);
      return result;
    },
    discard(id: string) {
      if (record?.id !== id) return;
      record = null;
      busy = false;
      const ticket = generation;
      void enqueue(() =>
        ticket === generation ? options.storage.removeItem(KEY) : undefined,
      ).catch(() => {});
      emit();
    },
  };
}
