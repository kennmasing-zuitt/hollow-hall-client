// Skybox enquiry requests. Everything goes through the single API client.
import { api } from "../../api.js";

// Sends an enquiry. It takes no payment and holds no tickets. Returns the enquiry
// ({ ref, eventId, tierId, tierName, partySize, occasion, company, status, createdAt, email }).
// Rejects with 404 (no event), 409 (the tier is not on request) or 422
// ({ errors: { field: message } }).
// TODO(EBS-17): the path and the shapes are guesses until the backend exists.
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
