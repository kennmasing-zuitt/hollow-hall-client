// Mock references, in the shape the server allocates them: HHB- (bookings), HHE- (enquiries),
// HHP- (payments), then the day it was made in Asia/Manila (YYMMDD), then a counter of at least
// four digits that keeps growing past 9999. The browser never makes a real one: these exist only
// so mock mode reads like the real API. A reference never changes after it is made.
const TIME_ZONE = "Asia/Manila";

const dayFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
});

// "261209" for the Manila day of a moment (23:30 UTC is already the next day in Manila).
export function manilaYYMMDD(value = new Date()) {
    const parts = {};
    for (const { type, value: text } of dayFormatter.formatToParts(new Date(value))) {
        parts[type] = text;
    }
    return `${parts.year}${parts.month}${parts.day}`;
}

export const formatRef = (prefix, day, seq) => `${prefix}-${day}-${String(seq).padStart(4, "0")}`;

// The next reference of `prefix` for the day of `now`: one more than the highest counter any of
// `existing` already has for that day (1 when there is none), so a reference is never reused.
export function nextRef(prefix, existing, now = new Date()) {
    const day = manilaYYMMDD(now);
    const head = `${prefix}-${day}-`;
    let last = 0;
    for (const ref of existing) {
        if (typeof ref !== "string" || !ref.startsWith(head)) continue;
        const seq = Number(ref.slice(head.length));
        if (Number.isInteger(seq) && seq > last) last = seq;
    }
    return formatRef(prefix, day, last + 1);
}
