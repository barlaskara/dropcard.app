import os from "node:os";
import { Worker } from "node:worker_threads";
import type {
  DrawCodeLocation,
  FindBestMatchResult,
  SearchOptions,
  StoredDrawCode,
} from "@dropnote/vision-core";
import {
  SyncDoodleMatcher,
  type DoodleMatcherPort,
  type DuplicateCheckResult,
} from "../ports/DoodleMatcherPort";
import { DOODLE_MATCH_WORKER_CODE } from "./generated/doodleMatchWorkerCode";

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface PendingTask {
  id: number;
  payload: Record<string, unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WorkerSlot {
  worker: Worker;
  busyTask: PendingTask | null;
}

export interface WorkerPoolDoodleMatcherOptions {
  poolSize?: number;
  maxQueueSize?: number;
  taskTimeoutMs?: number;
}

function defaultPoolSize(): number {
  const cpus =
    typeof os.availableParallelism === "function"
      ? os.availableParallelism()
      : os.cpus().length;
  return Math.min(4, Math.max(1, Math.min(2, cpus - 1 || 1)));
}

/**
 * Bounded `node:worker_threads` pool that runs CPU-heavy DropCode bitmap
 * matching and duplicate checks off the Node.js main event loop.
 * Workers spawn lazily on first use and are `unref()`'d so they never pin
 * the process open during shutdown or tests.
 */
export class WorkerPoolDoodleMatcher implements DoodleMatcherPort {
  private readonly poolSize: number;
  private readonly maxQueueSize: number;
  private readonly taskTimeoutMs: number;
  private readonly fallback = new SyncDoodleMatcher();
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: PendingTask[] = [];
  private nextId = 1;
  private disposed = false;
  private workerUnavailable = false;

  constructor(options: WorkerPoolDoodleMatcherOptions = {}) {
    this.poolSize = Math.max(1, Math.min(8, options.poolSize ?? defaultPoolSize()));
    this.maxQueueSize = Math.max(1, options.maxQueueSize ?? 64);
    this.taskTimeoutMs = Math.max(500, options.taskTimeoutMs ?? 10_000);
  }

  private createSlot(): WorkerSlot | null {
    try {
      const worker = new Worker(DOODLE_MATCH_WORKER_CODE, { eval: true });
      worker.unref();
      const slot: WorkerSlot = { worker, busyTask: null };

      worker.on("message", (msg: WorkerResponse) => {
        const task = slot.busyTask;
        slot.busyTask = null;
        if (task && task.id === msg.id) {
          clearTimeout(task.timer);
          if (msg.ok) {
            task.resolve(msg.result);
          } else {
            task.reject(new Error(msg.error || "Doodle matcher worker error."));
          }
        }
        this.drainQueue();
      });

      worker.on("error", (err) => {
        const task = slot.busyTask;
        slot.busyTask = null;
        if (task) {
          clearTimeout(task.timer);
          task.reject(err);
        }
        this.removeAndReplaceSlot(slot);
      });

      worker.on("exit", (code) => {
        const task = slot.busyTask;
        slot.busyTask = null;
        if (task) {
          clearTimeout(task.timer);
          task.reject(new Error(`Doodle matcher worker exited with code ${code}.`));
        }
        this.removeAndReplaceSlot(slot);
      });

      this.slots.push(slot);
      return slot;
    } catch (err) {
      if (this.slots.length === 0) {
        this.workerUnavailable = true;
        console.warn(
          "[doodle-matcher] worker_threads unavailable, falling back to sync matcher:",
          err instanceof Error ? err.message : String(err),
        );
      }
      return null;
    }
  }

  private removeAndReplaceSlot(slot: WorkerSlot): void {
    const idx = this.slots.indexOf(slot);
    if (idx >= 0) {
      this.slots.splice(idx, 1);
    }
    if (!this.disposed && this.queue.length > 0) {
      this.drainQueue();
    }
  }

  private findOrSpawnIdleSlot(): WorkerSlot | null {
    const idle = this.slots.find((s) => s.busyTask === null);
    if (idle) return idle;
    if (this.slots.length < this.poolSize) {
      return this.createSlot();
    }
    return null;
  }

  private drainQueue(): void {
    if (this.disposed) return;
    while (this.queue.length > 0) {
      const slot = this.findOrSpawnIdleSlot();
      if (!slot) break;
      const next = this.queue.shift()!;
      slot.busyTask = next;
      try {
        slot.worker.postMessage(next.payload);
      } catch (err) {
        clearTimeout(next.timer);
        slot.busyTask = null;
        next.reject(err);
      }
    }
  }

  private runTask<T>(payloadWithoutId: Record<string, unknown>): Promise<T> {
    if (this.disposed) {
      return Promise.reject(new Error("Doodle matcher pool has been disposed."));
    }
    if (this.workerUnavailable) {
      return Promise.reject(new Error("WORKER_UNAVAILABLE"));
    }
    if (this.queue.length >= this.maxQueueSize) {
      return Promise.reject(new Error("Doodle matcher queue is full. Please retry shortly."));
    }

    const id = this.nextId++;
    const payload = { ...payloadWithoutId, id };

    return new Promise<T>((resolve, reject) => {
      const task: PendingTask = {
        id,
        payload,
        resolve: (value) => resolve(value as T),
        reject,
        timer: setTimeout(() => {
          const qIdx = this.queue.indexOf(task);
          if (qIdx >= 0) {
            this.queue.splice(qIdx, 1);
          } else {
            const activeSlot = this.slots.find((s) => s.busyTask === task);
            if (activeSlot) {
              activeSlot.busyTask = null;
              void activeSlot.worker.terminate().catch(() => {});
            }
          }
          reject(new Error("Doodle matcher task timed out."));
        }, this.taskTimeoutMs),
      };

      this.queue.push(task);
      this.drainQueue();
    });
  }

  async findBestMatch(
    queryBitmap: Uint8Array,
    storedCodes: StoredDrawCode[],
    orientationUncertain = false,
    searchOptions?: SearchOptions,
  ): Promise<FindBestMatchResult> {
    if (this.workerUnavailable) {
      return this.fallback.findBestMatch(
        queryBitmap,
        storedCodes,
        orientationUncertain,
        searchOptions,
      );
    }
    try {
      return await this.runTask<FindBestMatchResult>({
        op: "findBestMatch",
        queryBitmap,
        storedCodes,
        orientationUncertain,
        searchOptions,
      });
    } catch (err) {
      if (err instanceof Error && err.message === "WORKER_UNAVAILABLE") {
        return this.fallback.findBestMatch(
          queryBitmap,
          storedCodes,
          orientationUncertain,
          searchOptions,
        );
      }
      throw err;
    }
  }

  async checkDuplicateWithLocation(
    candidateBitmap: Uint8Array,
    existingCodes: StoredDrawCode[],
    candidateLocation?: DrawCodeLocation,
  ): Promise<DuplicateCheckResult> {
    if (this.workerUnavailable) {
      return this.fallback.checkDuplicateWithLocation(
        candidateBitmap,
        existingCodes,
        candidateLocation,
      );
    }
    try {
      return await this.runTask<DuplicateCheckResult>({
        op: "checkDuplicateWithLocation",
        candidateBitmap,
        existingCodes,
        candidateLocation,
      });
    } catch (err) {
      if (err instanceof Error && err.message === "WORKER_UNAVAILABLE") {
        return this.fallback.checkDuplicateWithLocation(
          candidateBitmap,
          existingCodes,
          candidateLocation,
        );
      }
      throw err;
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    while (this.queue.length > 0) {
      const task = this.queue.shift()!;
      clearTimeout(task.timer);
      task.reject(new Error("Doodle matcher pool disposed."));
    }
    const active = this.slots.splice(0, this.slots.length);
    await Promise.allSettled(
      active.map(async (slot) => {
        if (slot.busyTask) {
          clearTimeout(slot.busyTask.timer);
          slot.busyTask.reject(new Error("Doodle matcher pool disposed."));
          slot.busyTask = null;
        }
        await slot.worker.terminate();
      }),
    );
  }
}
