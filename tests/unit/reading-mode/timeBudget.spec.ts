import { TimeBudget } from '../../../src/reading-mode/utils/timeBudget';

describe('TimeBudget', () => {
    let now = 0;

    beforeEach(() => {
        now = 1000;
        jest.spyOn(performance, 'now').mockImplementation(() => now);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const work = (budget: TimeBudget, duration: number): void => {
        now += duration;
        budget.spend(duration);
    };

    it('lets short work start at once', () => {
        const budget = new TimeBudget();
        expect(budget.getPause()).toBe(0);
        for (let index = 0; index < 10; index++) {
            work(budget, 10);
            expect(budget.getPause()).toBe(0);
        }
    });

    it('pauses after long work, but not forever', () => {
        const budget = new TimeBudget();
        work(budget, 300);
        const pause = budget.getPause();
        expect(pause).toBe(400);
        now += pause;
        expect(budget.getPause()).toBe(0);

        work(budget, 60_000);
        expect(budget.getPause()).toBe(500);
    });

    it('leaves most of the time to others when work is repeated all along', () => {
        const budget = new TimeBudget();
        const start = now;
        let worked = 0;
        while (now - start < 20_000) {
            now += budget.getPause();
            work(budget, 50);
            worked += 50;
        }
        expect(worked / (now - start)).toBeLessThan(0.3);
    });
});
