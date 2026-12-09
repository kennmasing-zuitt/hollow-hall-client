// Pure helpers for the organiser Enquiries inbox (EBS-18, EBS-99): status labels, the reply
// check, what a failed reply means and the list address. The mock "server" runs the same reply
// check as the form and the real server (hollow-hall-server v1.3.0, replyInput.dto.ts).
export const ENQUIRY_STATUSES = ["new", "replied"];

export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "new", label: "New" },
    { key: "replied", label: "Replied" },
];

export const REPLY_MAX = 2000;

// A reply is saved first ("queued"), then the mail server takes it ("sent") or not ("failed").
// "sent" means the mail server accepted the email, not that it was delivered or opened.
export const DELIVERY_STATUSES = ["queued", "sent", "failed"];

const DELIVERY_LABELS = { queued: "Queued", sent: "Sent", failed: "Failed" };

export const deliveryLabel = (status) => DELIVERY_LABELS[status] ?? "";

export const UNKNOWN_REPLY_MESSAGE =
    "We could not confirm your reply. Check the replies below before you try again.";
// The server's own text for a 502 (AppError.ts EmailNotSentError).
export const NOT_SENT_MESSAGE = "The reply is saved but the email was not sent. Try again.";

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

// What a failed POST /admin/enquiries/:ref/replies means for the page:
//   validation  422, the server's text for the box (nothing was saved)
//   in-flight   409, the same text is being sent, or the enquiry has too many replies
//   not-sent    502, the reply is saved as "failed" and the email did not go out
//   unknown     no answer, or an answer we cannot read: the reply may or may not be saved
export function replyOutcome(error) {
    const response = error?.response;
    const data = response?.data;
    const text = typeof data?.message === "string" ? data.message : "";
    switch (response?.status) {
        case 422:
            return {
                kind: "validation",
                message: data?.errors?.message || text || "Write a reply before you send it.",
            };
        case 409:
            return { kind: "in-flight", message: text || "This reply is already being sent." };
        case 502:
            return { kind: "not-sent", message: text || NOT_SENT_MESSAGE };
        default:
            return { kind: "unknown", message: UNKNOWN_REPLY_MESSAGE };
    }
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
