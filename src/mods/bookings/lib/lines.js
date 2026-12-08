// The tier lines of a booking, from `booking.items` only (the server's one line per tier bought:
// { tierId, name, type, qty, unitPrice, lineTotal, inclusions }). The older `booking.tier` alias
// (the first line) is not read anywhere.

// A new array of the lines, in the order the server sent them.
export function bookingLines(booking) {
    return Array.isArray(booking?.items) ? [...booking.items] : [];
}

export const isVipLine = (line) => line?.type === "vip";

// True when at least one line is a VIP tier.
export const hasVip = (booking) => bookingLines(booking).some(isVipLine);

// The VIP lines, for the inclusions blocks.
export const vipLines = (booking) => bookingLines(booking).filter(isVipLine);

// What one line includes. Always an array.
export const lineInclusions = (line) => (Array.isArray(line?.inclusions) ? line.inclusions : []);

// "2 × Gold, 1 × General admission": the lines as one sentence part.
export const linesText = (booking) =>
    bookingLines(booking)
        .map((line) => `${line.qty} × ${line.name}`)
        .join(", ");

// The short name for the big stat block: "GA" for general admission, else the tier's own name.
export const lineShortName = (line) =>
    /^general admission$/i.test(line?.name ?? "") ? "GA" : (line?.name ?? "");
