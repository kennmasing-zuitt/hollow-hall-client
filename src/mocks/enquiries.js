// Mock "server" side of the Skybox enquiries (EBS-17). An enquiry only records the request:
// it never changes a tier's `remaining`, never makes a hold and never takes payment.
//
// The organiser inbox (EBS-18) reads and answers them from here too.
//
// Matches hollow-hall-server v1.3.0 (POST /enquiries): mobile stored as +639XXXXXXXXX, blank
// company/notes stored as "", the reference allocated here the way the server does.
//
// The inbox answers like hollow-hall-server v1.3.0 (EBS-99): a reply carries `toEmail` and a
// `deliveryStatus` (queued | sent | failed), `sentAt` is null until it is sent, and the
// enquiry becomes "replied" only when a reply is "sent". Nothing is really emailed.
import { enquiryRef, normalizePhMobile, validateEnquiry } from "../mods/enquiries/lib/enquiry.js";
import { validateReply } from "../mods/admin-enquiries/lib/adminEnquiries.js";
import { paginate } from "../mods/events/lib/eventSearch.js";
import { mockEvents } from "./events.js";
import { nextRef } from "./refs.js";

const HOUR_MS = 60 * 60 * 1000;

// [buyer, email, party size, occasion, mobile, notes, hours ago, replied]. Event 1 (SB19) is
// the only event with a Skybox tier.
const SEEDS = [
    [
        "Ana Reyes",
        "ana.reyes@example.com",
        6,
        "friends",
        "",
        "Birthday group. Can we get a box near the left stage?",
        5,
        false,
    ],
    ["Andrea Santos", "andrea.s@example.com", 8, "friends", "0917 555 0188", "", 20, false],
    [
        "Miguel Reyes",
        "mreyes@example.com",
        4,
        "friends",
        "+63 917 555 0123",
        "Is food service included?",
        30,
        true,
    ],
    [
        "Paolo Lim",
        "paolo.lim@example.com",
        8,
        "company",
        "",
        "Company outing. We need an invoice.",
        52,
        false,
    ],
    ["Tina Garcia", "tina.garcia@example.com", 5, "friends", "", "", 75, true],
    [
        "Dan Mercado",
        "dan.mercado@example.com",
        6,
        "friends",
        "0918 555 0166",
        "Two guests use a wheelchair.",
        100,
        false,
    ],
    ["Carla Dizon", "carla.dizon@example.com", 3, "friends", "", "", 150, true],
    [
        "Rico Villanueva",
        "rico.v@example.com",
        8,
        "other",
        "+63 920 555 0199",
        "Looking for the best view of the main stage.",
        200,
        true,
    ],
    ["Bea Ocampo", "bea.ocampo@example.com", 7, "friends", "", "", 270, false],
    [
        "Joel Tan",
        "joel.tan@example.com",
        4,
        "friends",
        "0919 555 0144",
        "Can we bring a small cake?",
        340,
        true,
    ],
    ["Lia Mendoza", "lia.mendoza@example.com", 6, "other", "", "", 410, true],
    [
        "Marco Bautista",
        "marco.b@example.com",
        2,
        "friends",
        "0917 555 0101",
        "Anniversary. Quiet corner if possible.",
        500,
        true,
    ],
    [
        "Gina Flores",
        "gina.flores@example.com",
        8,
        "other",
        "",
        "Fan club group of eight.",
        580,
        true,
    ],
    ["Noel Castro", "noel.castro@example.com", 5, "company", "0922 555 0177", "", 650, true],
];

let enquiries = [];

function seed() {
    const now = Date.now();
    const event = mockEvents.find((e) => e.id === "1");
    return SEEDS.map(
        ([name, email, partySize, occasion, mobile, notes, hoursAgo, replied], index) => {
            const createdAt = new Date(now - hoursAgo * HOUR_MS).toISOString();
            return {
                ref: enquiryRef(createdAt, 79 + index),
                eventId: event.id,
                tierId: "skybox",
                tierName: "Skybox",
                partySize,
                occasion,
                company: "",
                mobile: normalizePhMobile(mobile) ?? "",
                notes,
                newsOptIn: false,
                status: replied ? "replied" : "new",
                createdAt,
                name,
                email,
                replies: replied
                    ? [
                          {
                              message:
                                  "Thanks for asking. We can hold a box for you. We will call you today.",
                              sentAt: new Date(Date.parse(createdAt) + 2 * HOUR_MS).toISOString(),
                              by: "Hollow Hall Admin",
                              toEmail: email,
                              deliveryStatus: "sent",
                          },
                      ]
                    : [],
            };
        },
    );
}

// Tests only: what the next reply becomes. "sent" is the normal answer; "failed" is the server's
// 502 (the reply is kept as failed); "queued" is a 201 whose reply is not sent yet.
let replyOutcome = "sent";
export function setMockReplyOutcome(outcome) {
    replyOutcome = outcome;
}

// The server keeps at most this many replies for one enquiry (service/constants.ts).
const MAX_REPLIES = 50;

export function resetEnquiries() {
    enquiries = seed();
    replyOutcome = "sent";
}

resetEnquiries();

// POST /enquiries { eventId, tierId, partySize, occasion, company, mobile, notes, newsOptIn }
export function createEnquiry(body, user) {
    const event = mockEvents.find((e) => e.id === String(body?.eventId ?? ""));
    if (!event) return [404, { message: "Event not found." }];

    const tier = event.tiers.find((t) => t.id === String(body?.tierId ?? ""));
    if (!tier || !tier.onRequest) {
        return [409, { message: "This ticket type is not taken by enquiry." }];
    }

    const errors = validateEnquiry(body, { maxParty: tier.maxParty ?? 8 });
    if (Object.keys(errors).length) {
        return [422, { message: "Check the highlighted fields.", errors }];
    }

    const now = new Date();
    const madeAt = now.toISOString();
    const enquiry = {
        ref: nextRef(
            "HHE",
            enquiries.map((e) => e.ref),
            now,
        ),
        eventId: event.id,
        tierId: tier.id,
        tierName: tier.name,
        partySize: Number(body.partySize),
        occasion: body.occasion,
        company: String(body.company ?? "").trim(),
        mobile: normalizePhMobile(body.mobile),
        notes: String(body.notes ?? "").trim(),
        newsOptIn: body.newsOptIn === true,
        status: "new",
        createdAt: madeAt,
        name: user.name,
        email: user.email,
        replies: [],
    };
    enquiries.push(enquiry);
    return [201, { enquiry }];
}

const createdAt = (enquiry) => Date.parse(enquiry.createdAt);

// Newest first. The reference breaks a tie so the order never jumps between requests.
const newestFirst = (a, b) => createdAt(b) - createdAt(a) || b.ref.localeCompare(a.ref);

// The enquiry as the organiser sees it: the event joined in, copies of the lists.
function toAdminEnquiry(enquiry) {
    const event = mockEvents.find((e) => e.id === enquiry.eventId);
    return {
        ...enquiry,
        event: event
            ? { id: event.id, title: event.title, startsAt: event.startsAt, venue: event.venue }
            : { id: enquiry.eventId, title: "", startsAt: null, venue: "" },
        replies: enquiry.replies.map((reply) => ({ ...reply })),
    };
}

// GET /admin/enquiries?status=&page=
export function listAdminEnquiries(query = {}) {
    const status = query.status === "new" || query.status === "replied" ? query.status : "";
    const sorted = [...enquiries].sort(newestFirst);
    const found = status ? sorted.filter((e) => e.status === status) : sorted;
    const counts = {
        all: enquiries.length,
        new: enquiries.filter((e) => e.status === "new").length,
        replied: enquiries.filter((e) => e.status === "replied").length,
    };
    const result = paginate(found, query.page);
    return [200, { ...result, items: result.items.map(toAdminEnquiry), counts }];
}

// GET /admin/enquiries/:ref
export function getAdminEnquiry(ref) {
    const enquiry = enquiries.find((e) => e.ref === ref);
    return enquiry
        ? [200, { enquiry: toAdminEnquiry(enquiry) }]
        : [404, { message: "Enquiry not found." }];
}

// POST /admin/enquiries/:ref/replies { message }
export function replyToEnquiry(ref, body, admin) {
    const enquiry = enquiries.find((e) => e.ref === ref);
    if (!enquiry) return [404, { message: "Enquiry not found." }];

    const problem = validateReply(body?.message);
    if (problem) return [422, { message: problem, errors: { message: problem } }];

    const message = String(body.message).trim();
    // As the server does: the same text already sent is answered again, with no second entry;
    // the same text still queued is 409; the same text that failed is tried again on its entry.
    const same = enquiry.replies.find((reply) => reply.message === message);
    if (same?.deliveryStatus === "sent") return [201, { enquiry: toAdminEnquiry(enquiry) }];
    if (same?.deliveryStatus === "queued") {
        return [409, { message: "This reply is already being sent." }];
    }
    if (!same && enquiry.replies.length >= MAX_REPLIES) {
        return [409, { message: "This enquiry has too many replies." }];
    }
    const reply = same ?? {
        message,
        sentAt: null,
        by: admin?.name ?? "",
        toEmail: enquiry.email,
        deliveryStatus: "queued",
    };
    if (!same) enquiry.replies.push(reply);

    if (replyOutcome === "queued") return [201, { enquiry: toAdminEnquiry(enquiry) }];
    if (replyOutcome === "failed") {
        reply.deliveryStatus = "failed";
        return [502, { message: "The reply is saved but the email was not sent. Try again." }];
    }
    reply.deliveryStatus = "sent";
    reply.sentAt = new Date().toISOString();
    enquiry.status = "replied";
    return [201, { enquiry: toAdminEnquiry(enquiry) }];
}
