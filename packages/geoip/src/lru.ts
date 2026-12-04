export class LruCache<T> {
  private readonly max: number;
  private readonly values = new Map<string, T>();

  constructor(max: number) {
    this.max = Number.isFinite(max) && max >= 1 ? Math.floor(max) : 1;
  }

  has(key: string): boolean {
    return this.values.has(key);
  }

  get(key: string): T | undefined {
    if (!this.values.has(key)) {
      return undefined;
    }
    const value = this.values.get(key) as T;
    this.values.delete(key);
    this.values.set(key, value);
    return value;
  }

  set(key: string, value: T): void {
    if (this.values.has(key)) {
      this.values.delete(key);
    }
    this.values.set(key, value);
    while (this.values.size > this.max) {
      const oldest = this.values.keys().next().value;
      if (oldest === undefined) {
        return;
      }
      this.values.delete(oldest);
    }
  }
}
