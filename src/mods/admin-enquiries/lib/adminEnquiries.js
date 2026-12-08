// Pure helpers for the organiser Enquiries inbox (EBS-18): status labels, the reply check and
// the list address. The mock "server" runs the same reply check as the form, so the real API
// can replace it later.
//
// TODO(EBS-18): statuses, the reply limit and the query names are guesses until the backend
// exists.
export const ENQUIRY_STATUSES = ["new", "replied"];

export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "new", label: "New" },
    { key: "replied", label: "Replied" },
];

export const REPLY_MAX = 2000;

export function enquiryStatusLabel(status) {
    return STATUS_FILTERS.find((item) => item.key && item.key === status)?.label ?? "";
}

// Returns a message for the first problem, or "" when the reply is fine.
export function validateReply(message) {
    const text = String(message ?? "").trim();
    if (!text) return "Write a reply before you send it.";
    if (text.length > REPLY_MAX) return `Use ${REPLY_MAX} characters or fewer.`;
    return "";
}

const first = (value) => (Array.isArray(value) ? value[0] : value);

// ?status=&page= for the inbox. Junk values fall back to defaults.
export function parseEnquiriesQuery(query = {}) {
    const status = String(first(query.status) ?? "").trim();
    const page = Number(first(query.page));
    return {
        status: ENQUIRY_STATUSES.includes(status) ? status : "",
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

export function toEnquiriesQuery(state = {}) {
    const clean = parseEnquiriesQuery(state);
    const query = {};
    if (clean.status) query.status = clean.status;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}
