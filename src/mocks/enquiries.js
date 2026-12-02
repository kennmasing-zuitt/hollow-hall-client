// Mock "server" side of the Skybox enquiries (EBS-17). An enquiry only records the request:
// it never changes a tier's `remaining`, never makes a hold and never takes payment.
//
// TODO(EBS-17): paths, field names and the enquiry shape are guesses until the backend
// exists. The admin inbox for these is EBS-18.
import { enquiryRef, validateEnquiry } from "../utils/enquiry.js";
import { mockEvents } from "./events.js";

// The first reference ends in 0093, like the ticket's example.
const FIRST_SEQ = 93;

let enquiries = [];

export function resetEnquiries() {
    enquiries = [];
}

// POST /enquiries { eventId, tierId, partySize, contact, mobile, notes, newsOptIn }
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

    const enquiry = {
        ref: enquiryRef(event.startsAt, FIRST_SEQ + enquiries.length),
        eventId: event.id,
        tierId: tier.id,
        tierName: tier.name,
        partySize: Number(body.partySize),
        contact: body.contact,
        mobile: String(body.mobile ?? "").trim(),
        notes: String(body.notes ?? "").trim(),
        newsOptIn: body.newsOptIn === true,
        status: "new",
        createdAt: new Date().toISOString(),
        email: user.email,
    };
    enquiries.push(enquiry);
    return [201, { enquiry }];
}
