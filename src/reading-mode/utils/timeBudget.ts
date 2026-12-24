/** How much time can be spent at once, for example when a note is opened. */
const FREE_TIME_MS = 200;
/** The part of the time which can be spent all along. */
const SHARE = 0.25;
const MAX_PAUSE_MS = 500;

/**
 * Limits the time for work which is repeated after each change. Obsidian adds a long note in
 * a hundred parts or more, and would take several times longer if all were checked after each.
 */
export class TimeBudget {
    private spent = 0;
    private updated = performance.now();

    spend(duration: number): void {
        this.recover();
        this.spent += duration;
    }

    /** Get how long to wait before the next work. */
    getPause(): number {
        this.recover();
        return Math.min(Math.max(0, this.spent - FREE_TIME_MS) / SHARE, MAX_PAUSE_MS);
    }

    private recover(): void {
        const now = performance.now();
        this.spent = Math.max(0, this.spent - (now - this.updated) * SHARE);
        this.updated = now;
    }
}
