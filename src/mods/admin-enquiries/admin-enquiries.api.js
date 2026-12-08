// Organiser requests for the Enquiries inbox (EBS-18). Everything goes through the single API
// client. Only administrators may call these: the server answers 403 to anyone else.
// TODO(EBS-18): paths and shapes are guesses until the backend exists.
import { api } from "../../api.js";

// One page: { items, page, pageSize, total, totalPages, counts: { all, new, replied } }.
export async function listAdminEnquiries(params = {}) {
    const { data } = await api.get("/admin/enquiries", { params });
    return data;
}

export async function fetchAdminEnquiry(ref) {
    const { data } = await api.get(`/admin/enquiries/${encodeURIComponent(ref)}`);
    return data.enquiry;
}

// Resolves with the updated enquiry (status "replied", the new reply last).
export async function replyToEnquiry(ref, message) {
    const { data } = await api.post(`/admin/enquiries/${encodeURIComponent(ref)}/replies`, {
        message,
    });
    return data.enquiry;
}
