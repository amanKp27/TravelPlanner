import { createHash } from "node:crypto";

// Cache normalized offers only. Seller tokens and redirects never enter the cache.
export function providerPool(now = Date.now) {
  const cache = new Map(), pending = new Map(), counters = new Map();
  let size = 0;
  return async (provider, token, input, limit, run) => {
    const key = createHash("sha256").update(JSON.stringify([provider, token, input])).digest("hex");
    const time = now();
    const saved = cache.get(key);
    if (saved?.until > time) return {...saved.value, cached:true};
    if (pending.has(key)) return pending.get(key);
    const day = Math.floor(time / 86400000);
    const count = counters.get(provider);
    const used = count?.day === day ? count.used : 0;
    if (used >= limit || pending.size >= 12) {
      throw Object.assign(new Error("Search allowance reached. Try the provider directly."), {status:429});
    }
    counters.set(provider,{day,used:used+1});
    const task = Promise.resolve().then(run).then(offers => {
      const value = {provider, offers, checkedAt:new Date(time).toISOString()};
      if (!input.bookingToken && !input.departureToken && offers.length) {
        const bytes = Buffer.byteLength(JSON.stringify(value));
        if (saved) { size -= saved.bytes; cache.delete(key); }
        cache.set(key,{value,until:time+300000,bytes});
        size += bytes;
        while (cache.size > 100 || size > 4000000) {
          const first = cache.keys().next().value;
          size -= cache.get(first).bytes;
          cache.delete(first);
        }
      }
      return value;
    }).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  };
}

export const pooled = providerPool();
