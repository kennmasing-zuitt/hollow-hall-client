// Booking requests. Everything goes through the single API client.
import { api } from "../api.js";

// The booking as the server reports it now. `status` is "pending" (payment being checked),
// "confirmed", "failed" or "cancelled". `qrCode` is the text the gate code is drawn from; the
// server builds it from the booking reference only. Rejects with 404 when there is no such booking for this user.
// TODO(EBS-11): the path and the booking shape are guesses until the backend exists.
export async function fetchBooking(ref) {
    const { data } = await api.get(`/bookings/${encodeURIComponent(ref)}`);
    return data.booking;
}

// The signed-in user's bookings, all statuses. The server returns only this user's.
// TODO(EBS-12): the path and the response shape are guesses until the backend exists.
export async function fetchMyBookings() {
    const { data } = await api.get("/bookings");
    return data.bookings;
}
