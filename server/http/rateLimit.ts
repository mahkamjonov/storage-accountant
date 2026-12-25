// So'rovlar soni chegarasi: bitta odam (yoki buzilgan sahifa) hamma uchun serverni band qilib qo'ymasin.
// Xotirada saqlanadi: serverless'da har nusxada alohida, umumiy chegara esa Netlify'ning o'zida (netlify/functions/api.mts).

export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  /** true — ruxsat; false — shu oynada `limit`dan oshdi. */
  allow(key: string, limit: number): boolean {
    const now = this.now();
    let hit = this.hits.get(key);
    if (!hit || hit.resetAt <= now) {
      if (this.hits.size >= this.maxKeys) this.sweep(now);
      hit = { count: 0, resetAt: now + this.windowMs };
      this.hits.set(key, hit);
    }
    hit.count += 1;
    return hit.count <= limit;
  }

  get size(): number {
    return this.hits.size;
  }

  private sweep(now: number): void {
    for (const [key, hit] of this.hits) if (hit.resetAt <= now) this.hits.delete(key);
    // Hammasi hali amalda bo'lsa ham xotira o'smaydi: eng eskilari chiqariladi.
    for (const key of this.hits.keys()) {
      if (this.hits.size < this.maxKeys) break;
      this.hits.delete(key);
    }
  }
}
