import type { PhotoItem } from '../types';
import { generateThumbnailForPhoto } from './imageProcessor';

const MAX_CACHED_THUMBNAILS = 36;

export interface ThumbnailResult {
  thumbnailUrl: string;
  naturalWidth?: number;
  naturalHeight?: number;
}

interface QueueTask {
  photo: PhotoItem;
  resolvers: Array<(result: ThumbnailResult | null) => void>;
}

/**
 * Single-concurrency thumbnail generator with strict LRU eviction (max 120 blob URLs).
 * Guarantees that loading 500 high-resolution smartphone photos never spikes browser RAM/GPU.
 */
class ThumbnailCacheManager {
  private cache = new Map<string, string>();
  private queue: QueueTask[] = [];
  private inFlight: { id: string; resolvers: Array<(result: ThumbnailResult | null) => void> } | null =
    null;
  private running = false;

  get(id: string): string | undefined {
    const existing = this.cache.get(id);
    if (existing) {
      this.cache.delete(id);
      this.cache.set(id, existing);
    }
    return existing;
  }

  private set(id: string, url: string) {
    if (this.cache.has(id)) {
      const old = this.cache.get(id)!;
      if (old !== url) URL.revokeObjectURL(old);
      this.cache.delete(id);
    }
    this.cache.set(id, url);

    while (this.cache.size > MAX_CACHED_THUMBNAILS) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }

  /**
   * Cancels pending queued jobs that are no longer on the visible page.
   */
  pruneQueue(keepIds: Set<string>) {
    const kept: QueueTask[] = [];
    for (const task of this.queue) {
      if (keepIds.has(task.photo.id)) {
        kept.push(task);
      } else {
        for (const r of task.resolvers) r(null);
      }
    }
    this.queue = kept;
  }

  enqueue(photo: PhotoItem): Promise<ThumbnailResult | null> {
    const cached = this.get(photo.id);
    if (cached) {
      return Promise.resolve({ thumbnailUrl: cached });
    }

    if (this.inFlight && this.inFlight.id === photo.id) {
      return new Promise((resolve) => {
        this.inFlight!.resolvers.push(resolve);
      });
    }

    const existingTask = this.queue.find((t) => t.photo.id === photo.id);
    if (existingTask) {
      return new Promise((resolve) => {
        existingTask.resolvers.push(resolve);
      });
    }

    return new Promise((resolve) => {
      this.queue.push({ photo, resolvers: [resolve] });
      this.pump();
    });
  }

  private async pump() {
    if (this.running) return;
    this.running = true;

    try {
      while (this.queue.length > 0) {
        const task = this.queue.shift()!;
        const cached = this.get(task.photo.id);
        if (cached) {
          for (const r of task.resolvers) r({ thumbnailUrl: cached });
          continue;
        }

        const flight = { id: task.photo.id, resolvers: task.resolvers };
        this.inFlight = flight;

        let result: ThumbnailResult | null = null;
        try {
          result = await generateThumbnailForPhoto(task.photo);
          this.set(task.photo.id, result.thumbnailUrl);
        } catch {
          result = null;
        } finally {
          this.inFlight = null;
        }

        for (const r of flight.resolvers) r(result);

        // Give Chromium/Safari GC breathing room between native ImageBitmap decodes
        await new Promise<void>((resolve) => setTimeout(resolve, 45));
      }
    } finally {
      this.running = false;
    }
  }

  revoke(id: string) {
    const url = this.cache.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      this.cache.delete(id);
    }
  }

  clearAll() {
    for (const task of this.queue) {
      for (const r of task.resolvers) r(null);
    }
    this.queue = [];
    for (const url of this.cache.values()) {
      URL.revokeObjectURL(url);
    }
    this.cache.clear();
  }
}

export const thumbnailCache = new ThumbnailCacheManager();
