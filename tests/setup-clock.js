// Pins the clock for every test file so date-relative tests do not depend on when they run.
//
// src/mocks/events.js builds its dates from "now" (daysFromNow) when it loads, and the mock API
// hides events that already started. Without a fixed clock, Tonight / This week cards come and go
// with the time of day (they broke after 22:00 in Manila). This file is a vitest setupFile, so it
// runs before a test file imports the mocks.
//
// Only Date is faked: timers and promises keep working. Some tests call vi.useRealTimers() in
// afterEach, which would drop the pin, so it is put back before every test.
import { beforeEach, vi } from "vitest";

// Wed 2 Dec 2026, 15:00 in Manila (+08:00): mid-afternoon, far from midnight in Manila and UTC.
export const PINNED_NOW = new Date("2026-12-02T15:00:00+08:00");

function pinClock() {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(PINNED_NOW);
}

pinClock();

beforeEach(() => {
    if (!vi.isFakeTimers()) pinClock();
});
