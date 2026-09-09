import { randomUUID } from "node:crypto";
import { WatermarkRenderClaim, type RenderErrorCode } from "@lumio/shared";
import { renderImage, RenderFailure } from "./render";

export class WorkerHttpError extends Error {
  constructor(readonly status: number) {
    super(`worker_http_${status}`);
  }
}
export class WorkerClient {
  readonly workerId = randomUUID();
  private readonly origin: string;
  constructor(
    origin: string,
    private readonly key: string,
  ) {
    const url = new URL(origin);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !["", "/"].includes(url.pathname) ||
      key.length < 32 ||
      key.length > 256
    )
      throw new Error("执行服务配置无效");
    this.origin = url.origin;
  }
  private async request(
    path: string,
    init: RequestInit = {},
    lease?: string,
    signal?: AbortSignal,
  ) {
    const combined = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(35_000)])
      : AbortSignal.timeout(35_000);
    const response = await fetch(
      `${this.origin}/api/internal/watermark-render${path}`,
      {
        ...init,
        signal: combined,
        redirect: "error",
        headers: {
          "x-lumio-worker-key": this.key,
          ...(lease ? { "x-lumio-render-lease": lease } : {}),
          ...init.headers,
        },
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new WorkerHttpError(response.status);
    }
    return response;
  }
  private post(
    path: string,
    body: unknown,
    lease?: string,
    signal?: AbortSignal,
  ) {
    return this.request(
      path,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      lease,
      signal,
    );
  }
  async once(signal?: AbortSignal) {
    const response = await this.post(
      "/claim",
      { workerId: this.workerId },
      undefined,
      signal,
    );
    const payload = (await response.json()) as { job: unknown };
    if (!payload.job) return false;
    const job = WatermarkRenderClaim.parse(payload.job);
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal?.addEventListener("abort", stop, { once: true });
    if (signal?.aborted) controller.abort();
    const deadline = setTimeout(stop, 180_000);
    let renewing = false;
    const heartbeat = setInterval(() => {
      if (renewing || controller.signal.aborted) return;
      renewing = true;
      void this.post(
        `/${job.id}/heartbeat`,
        {},
        job.leaseToken,
        controller.signal,
      )
        .then((r) => r.body?.cancel())
        .catch(() => controller.abort())
        .finally(() => {
          renewing = false;
        });
    }, 25_000);
    try {
      const buffers = new Map<string, Buffer>();
      for (const material of job.materials) {
        const r = await this.request(
          `/${job.id}/materials/${material.id}`,
          {},
          job.leaseToken,
          controller.signal,
        );
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        if (!r.body) throw new RenderFailure("input_unavailable");
        const reader = r.body.getReader();
        try {
          while (true) {
            const next = await reader.read();
            if (next.done) break;
            bytes += next.value.length;
            if (bytes > material.bytes)
              throw new RenderFailure("input_unavailable");
            chunks.push(next.value);
          }
        } finally {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
        buffers.set(material.id, Buffer.concat(chunks));
      }
      const png = await renderImage(job, buffers, controller.signal);
      // The same lease and bytes make a lost completion response safely retryable.
      for (let attempt = 0; attempt < 2; attempt++) {
        const form = new FormData();
        form.append(
          "file",
          new Blob([new Uint8Array(png)], { type: "image/png" }),
          "result.png",
        );
        try {
          const r = await this.request(
            `/${job.id}/complete`,
            { method: "POST", body: form },
            job.leaseToken,
            controller.signal,
          );
          await r.body?.cancel();
          break;
        } catch (e) {
          if (attempt || (e instanceof WorkerHttpError && e.status < 500))
            throw e;
        }
      }
      console.log(JSON.stringify({ event: "render_completed", id: job.id }));
    } catch (e) {
      const code: RenderErrorCode =
        e instanceof RenderFailure
          ? e.code
          : e instanceof WorkerHttpError && e.status === 422
            ? "capacity_exceeded"
            : e instanceof WorkerHttpError && e.status === 503
              ? "storage_unavailable"
              : "renderer_failed";
      if (!signal?.aborted)
        await this.post(`/${job.id}/fail`, { code }, job.leaseToken)
          .then((r) => r.body?.cancel())
          .catch(() => undefined);
      console.log(
        JSON.stringify({ event: "render_attempt_failed", id: job.id, code }),
      );
    } finally {
      clearInterval(heartbeat);
      clearTimeout(deadline);
      signal?.removeEventListener("abort", stop);
      controller.abort();
    }
    return true;
  }
}
