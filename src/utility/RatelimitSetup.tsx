import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export const rateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, "1 m"),
  analytics: true,
});

// Word cards run on a pricier model, so their routes get a tighter cap per
// IP, both per minute and per day, to bound what abuse can cost.
const cardPerMinute = new Ratelimit({
  redis,
  prefix: "ratelimit:card:min",
  limiter: Ratelimit.slidingWindow(10, "1 m"),
  analytics: true,
});
const cardPerDay = new Ratelimit({
  redis,
  prefix: "ratelimit:card:day",
  limiter: Ratelimit.slidingWindow(100, "1 d"),
  analytics: true,
});

export async function limitCards(ip: string) {
  const minute = await cardPerMinute.limit(ip);
  if (!minute.success) return minute;
  return cardPerDay.limit(ip);
}
