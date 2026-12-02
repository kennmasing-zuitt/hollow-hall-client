// A small calendar file (.ics) for one event. Times are written in UTC, so they are right in
// any calendar app whatever the time zone of the person who opens the file.

const pad = (n) => String(n).padStart(2, "0");

function utcStamp(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return (
        `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
        `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
    );
}

// Text values: backslash, comma, semicolon and line breaks are escaped (RFC 5545).
const escapeText = (text) =>
    String(text ?? "")
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");

const DEFAULT_HOURS = 4;

// `event` is { title, acts, startsAt, endsAt?, venue }. `ref` makes the event id unique to the
// booking. Lines end with CRLF, including the last one.
export function buildIcs(event, ref = "") {
    const start = utcStamp(event.startsAt);
    const endSource = event.endsAt || new Date(event.startsAt).getTime() + DEFAULT_HOURS * 3600e3;
    const summary = [event.acts?.[0], event.title].filter(Boolean).join(" · ");
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Hollow Hall//Booking//EN",
        "CALSCALE:GREGORIAN",
        "BEGIN:VEVENT",
        `UID:${ref || event.id || start}@hollowhall`,
        `DTSTAMP:${utcStamp(Date.now())}`,
        `DTSTART:${start}`,
        `DTEND:${utcStamp(endSource)}`,
        `SUMMARY:${escapeText(summary)}`,
        `LOCATION:${escapeText(event.venue)}`,
        ref ? `DESCRIPTION:${escapeText(`Hollow Hall order ${ref}`)}` : "",
        "END:VEVENT",
        "END:VCALENDAR",
    ].filter(Boolean);
    return `${lines.join("\r\n")}\r\n`;
}
