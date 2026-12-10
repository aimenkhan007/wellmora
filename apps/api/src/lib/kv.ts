import { Redis } from 'ioredis';
import { config } from '../config';

/**
 * Small key-value store used for the dashboard cache, video room tokens and room state.
 * Redis in production; an in-memory map when REDIS_URL is not set (local dev and tests).
 */
export interface KV {
  kind: 'redis' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec?: number): Promise<void>;
  del(key: string): Promise<void>;
  delPrefix(prefix: string): Promise<void>;
  ping(): Promise<boolean>;
}

let redis: Redis | null = null;
let store: KV | null = null;

export function getRedis(): Redis | null {
  const url = config().REDIS_URL;
  if (!url) return null;
  if (!redis) {
    // maxRetriesPerRequest: null is required by BullMQ workers.
    redis = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: false });
    redis.on('error', (e) => console.error('[redis]', e.message));
  }
  return redis;
}

function memoryKV(): KV {
  const map = new Map<string, { value: string; expiresAt: number | null }>();
  const alive = (k: string) => {
    const e = map.get(k);
    if (!e) return null;
    if (e.expiresAt !== null && e.expiresAt < Date.now()) {
      map.delete(k);
      return null;
    }
    return e;
  };
  return {
    kind: 'memory',
    async get(k) {
      return alive(k)?.value ?? null;
    },
    async set(k, value, ttl) {
      map.set(k, { value, expiresAt: ttl ? Date.now() + ttl * 1000 : null });
    },
    async del(k) {
      map.delete(k);
    },
    async delPrefix(prefix) {
      for (const k of map.keys()) if (k.startsWith(prefix)) map.delete(k);
    },
    async ping() {
      return true;
    },
  };
}

function redisKV(r: Redis): KV {
  return {
    kind: 'redis',
    async get(k) {
      return r.get(`wm:${k}`);
    },
    async set(k, value, ttl) {
      if (ttl) await r.set(`wm:${k}`, value, 'EX', Math.max(1, Math.round(ttl)));
      else await r.set(`wm:${k}`, value);
    },
    async del(k) {
      await r.del(`wm:${k}`);
    },
    async delPrefix(prefix) {
      let cursor = '0';
      do {
        const [next, keys] = await r.scan(cursor, 'MATCH', `wm:${prefix}*`, 'COUNT', 200);
        cursor = next;
        if (keys.length) await r.del(...keys);
      } while (cursor !== '0');
    },
    async ping() {
      try {
        return (await r.ping()) === 'PONG';
      } catch {
        return false;
      }
    },
  };
}

export function kv(): KV {
  if (!store) {
    const r = getRedis();
    store = r ? redisKV(r) : memoryKV();
  }
  return store;
}

export async function kvJson<T>(key: string): Promise<T | null> {
  const raw = await kv().get(key);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function closeKV() {
  if (redis) await redis.quit().catch(() => undefined);
  redis = null;
  store = null;
}
