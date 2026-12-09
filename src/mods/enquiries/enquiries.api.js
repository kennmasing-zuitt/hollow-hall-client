// Skybox enquiry requests. Everything goes through the single API client.
import { api } from "../../api.js";

// POST /enquiries (hollow-hall-server v1.3.0). Signed-in users only; the server allocates the
// reference and takes the name and email from the session. It takes no payment, holds no tickets
// and sends no email. The mobile goes as typed: the server stores it as +639XXXXXXXXX.
// Returns the enquiry ({ ref, eventId, tierId, tierName, partySize, occasion, company, mobile,
// notes, newsOptIn, status, createdAt, name, email, replies }). Call it once per send: there is
// no idempotency key, so two requests make two enquiries.
// Rejects with 401 (signed out, handled by the client), 403 (CSRF, retried once by the client),
// 404 (no event), 409 (the ticket type is not taken by enquiry), 422
// ({ message, errors: { field: message } }) or 429 ({ message }: 5 enquiries an hour).
export async function sendEnquiry({
    eventId,
    tierId,
    partySize,
    occasion,
    company,
    mobile,
    notes,
    newsOptIn,
}) {
    const { data } = await api.post("/enquiries", {
        eventId,
        tierId,
        partySize,
        occasion,
        company,
        mobile,
        notes,
        newsOptIn,
    });
    return data.enquiry;
}
