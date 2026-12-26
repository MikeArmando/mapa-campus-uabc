const MAX_MESSAGES = 30;
const WINDOW_MS = 10_000;
const BLOCK_MS = 5 * 60 * 1000;

export class MessageLimit {
  private readonly windows = new Map<
    string,
    { startedAt: number; count: number }
  >();
  private readonly blockedIds = new Set<string>();

  isBlocked(userId: string): boolean {
    return this.blockedIds.has(userId);
  }

  accept(userId: string): boolean {
    const now = Date.now();
    const window = this.windows.get(userId);
    if (!window || now - window.startedAt >= WINDOW_MS) {
      this.windows.set(userId, { startedAt: now, count: 1 });
      return true;
    }
    window.count++;
    if (window.count <= MAX_MESSAGES) return true;
    this.block(userId);
    return false;
  }

  forget(userId: string): void {
    this.windows.delete(userId);
  }

  private block(userId: string): void {
    if (this.blockedIds.has(userId)) return;
    this.forget(userId);
    this.blockedIds.add(userId);
    setTimeout(() => this.blockedIds.delete(userId), BLOCK_MS);
  }
}
