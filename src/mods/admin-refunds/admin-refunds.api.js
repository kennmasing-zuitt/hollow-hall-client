// Organiser refunds (EBS-23). Everything goes through the single API client. Only
// administrators may call these: the server answers 403 to anyone else.
// TODO(EBS-23): paths and shapes are guesses until the backend exists.
import { api } from "../../api.js";

// One page: { items, page, pageSize, total, totalPages, counts: { all, pending, refunded, failed } }.
export async function listAdminRefunds(params = {}) {
    const { data } = await api.get("/admin/refunds", { params });
    return data;
}

// Sends no body: the server retries exactly the refund it already has, never an amount from
// the browser. Resolves with the refund row (status "pending" until the provider answers).
export async function retryRefund(ref) {
    const { data } = await api.post(`/admin/refunds/${encodeURIComponent(ref)}/retry`);
    return data.refund;
}
