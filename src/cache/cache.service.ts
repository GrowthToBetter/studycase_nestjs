import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

const MAX_MEMORY_ENTRIES = 500;
const MEMORY_PRUNE_INTERVAL_MS = 60_000;

@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly redis: Redis | null;
  private redisAvailable: boolean;
  private readonly pruneTimer: NodeJS.Timeout;
  private readonly memoryStore = new Map<
    string,
    { value: string; expiresAt: number }
  >();

  constructor(configService: ConfigService) {
    const redisUrl = configService.get<string>('REDIS_URL');

    if (redisUrl) {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 3000,
        retryStrategy: (times) => Math.min(times * 500, 30_000),
      });
      this.redisAvailable = true;

      this.redis.on('error', (err) => {
        if (this.redisAvailable) {
          this.logger.warn(`Redis unavailable, using fallback: ${err.message}`);
        }
        this.redisAvailable = false;
      });

      this.redis.on('ready', () => {
        if (!this.redisAvailable) {
          this.logger.log('Redis connection restored');
        }
        this.redisAvailable = true;
      });
    } else {
      this.redis = null;
      this.redisAvailable = false;
    }

    this.pruneTimer = setInterval(() => {
      this.pruneExpiredEntries();
    }, MEMORY_PRUNE_INTERVAL_MS);
    this.pruneTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.pruneTimer);
    this.memoryStore.clear();
    if (this.redis) {
      if (this.redisAvailable) {
        try {
          await this.redis.quit();
        } catch {
          this.redis.disconnect();
        }
      } else {
        this.redis.disconnect();
      }
    }
  }

  getDashboardKey(eventId: string): string {
    return `dashboard:event:${eventId}`;
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.redis && this.redisAvailable) {
      try {
        const raw = await this.redis.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch (err) {
        this.redisAvailable = false;
        this.logger.warn(
          `Redis GET fallback: ${err instanceof Error ? err.message : 'error'}`,
        );
      }
    }

    return this.getFromMemory<T>(key);
  }

  async set(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
    const serialized = JSON.stringify(value);

    if (this.redis && this.redisAvailable) {
      try {
        await this.redis.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch (err) {
        this.redisAvailable = false;
        this.logger.warn(
          `Redis SET fallback: ${err instanceof Error ? err.message : 'error'}`,
        );
      }
    }

    // Only write to bounded in-memory LRU when Redis is unavailable
    this.setInMemory(key, serialized, ttlSeconds);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;

    for (const key of keys) {
      this.memoryStore.delete(key);
    }

    if (this.redis && this.redisAvailable) {
      try {
        await this.redis.del(...keys);
      } catch (err) {
        this.redisAvailable = false;
        this.logger.warn(
          `Redis DEL fallback: ${err instanceof Error ? err.message : 'error'}`,
        );
      }
    }
  }

  async invalidateEventDashboard(eventId: string): Promise<void> {
    await this.del(this.getDashboardKey(eventId));
  }

  async invalidateEventDashboards(eventIds: string[]): Promise<void> {
    const uniqueKeys = [...new Set(eventIds)].map((id) =>
      this.getDashboardKey(id),
    );
    await this.del(...uniqueKeys);
  }

  private getFromMemory<T>(key: string): T | null {
    const entry = this.memoryStore.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }

    // LRU refresh: move to most-recently-used position
    this.memoryStore.delete(key);
    this.memoryStore.set(key, entry);
    return JSON.parse(entry.value) as T;
  }

  private setInMemory(
    key: string,
    serialized: string,
    ttlSeconds: number,
  ): void {
    this.memoryStore.delete(key);
    if (this.memoryStore.size >= MAX_MEMORY_ENTRIES) {
      this.pruneMemoryStore();
    }

    this.memoryStore.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  private pruneExpiredEntries(): void {
    const now = Date.now();
    for (const [k, entry] of this.memoryStore.entries()) {
      if (now > entry.expiresAt) {
        this.memoryStore.delete(k);
      }
    }
  }

  private pruneMemoryStore(): void {
    this.pruneExpiredEntries();

    while (this.memoryStore.size >= MAX_MEMORY_ENTRIES) {
      const first = this.memoryStore.keys().next();
      if (first.done) break;
      this.memoryStore.delete(first.value);
    }
  }
}
