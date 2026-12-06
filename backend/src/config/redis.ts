import Redis from 'ioredis';
import { env } from './env';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis | null {
  if (!env.redisUrl) {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    redisClient.on('error', (err) => {
      console.warn('[Redis] Connection warning:', err.message);
    });
  }
  return redisClient;
}
