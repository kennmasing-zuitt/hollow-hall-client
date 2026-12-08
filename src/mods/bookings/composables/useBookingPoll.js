// Reads one booking from the server and, while it is "pending" (or its refund, or its queued
// confirmation email, is), asks again
// every 3 seconds (up to 20 more times). The status is never worked out here: it is what the
// server says.
import { onBeforeUnmount, ref, watch } from "vue";
import { fetchBooking } from "../bookings.api.js";

export const POLL_MS = 3000;
export const MAX_POLLS = 20;

// `getRef` returns the booking reference (a getter, so a new address reloads the page).
// state: loading | ready | notFound | error
export function useBookingPoll(getRef) {
    const booking = ref(null);
    const state = ref("loading");
    const gaveUp = ref(false); // still pending after MAX_POLLS checks

    let requestId = 0; // only the latest request may change the page
    let polls = 0;
    let timer = null;
    let alive = true;

    function stop() {
        clearTimeout(timer);
        timer = null;
    }

    // Shows `data` and keeps asking while something is still settling.
    function show(data) {
        booking.value = data;
        state.value = "ready";
        const settling =
            data.status === "pending" ||
            data.refund?.status === "pending" ||
            data.confirmationEmail?.status === "queued";
        if (!settling) return;
        if (polls >= MAX_POLLS) {
            gaveUp.value = true;
            return;
        }
        timer = setTimeout(() => {
            polls += 1;
            fetchOnce({ background: true });
        }, POLL_MS);
    }

    // `background`: a timed re-read of a booking already on the page.
    async function fetchOnce({ background = false } = {}) {
        const id = ++requestId;
        try {
            const data = await fetchBooking(getRef());
            if (!alive || id !== requestId) return;
            show(data);
        } catch (error) {
            if (!alive || id !== requestId) return;
            // Only the email or a refund is still settling: a failed re-read (a 429, a dropped
            // connection) must not hide a booking that is already shown and not pending. Stop
            // asking quietly.
            if (background && booking.value && booking.value.status !== "pending") return;
            state.value = error.response?.status === 404 ? "notFound" : "error";
        }
    }

    // A fresh read: the page shows its loading state first.
    function load() {
        stop();
        polls = 0;
        gaveUp.value = false;
        booking.value = null;
        state.value = "loading";
        return fetchOnce();
    }

    // After giving up: read again and start counting again, keeping the page as it is.
    function checkAgain() {
        stop();
        polls = 0;
        gaveUp.value = false;
        return fetchOnce();
    }

    // Use a booking the page already has (the answer to a cancel), without a loading state.
    function replace(data) {
        stop();
        requestId += 1; // a read that is still on its way must not bring back the old booking
        polls = 0;
        gaveUp.value = false;
        show(data);
    }

    watch(getRef, load, { immediate: true });

    onBeforeUnmount(() => {
        alive = false;
        stop();
    });

    return { booking, state, gaveUp, load, checkAgain, replace };
}
