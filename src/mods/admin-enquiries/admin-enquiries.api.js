// Organiser requests for the Enquiries inbox (EBS-18, wired to the server in EBS-99). Everything
// goes through the single API client. Only administrators may call these: the server answers
// 401 signed out and 403 to anyone else (hollow-hall-server v1.3.0, admin-enquiries.routes.ts).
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

// Resolves with the enquiry as the server saved it (201). The new reply is last, with its own
// `deliveryStatus`; the enquiry is "replied" only once a reply is "sent". A failed send is a 502
// (the reply stays saved as "failed"): read it with `replyOutcome`.
export async function replyToEnquiry(ref, message) {
    const { data } = await api.post(`/admin/enquiries/${encodeURIComponent(ref)}/replies`, {
        message,
    });
    return data.enquiry;
}
