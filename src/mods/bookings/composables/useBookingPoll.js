// Reads one booking from the server and, while it is "pending" (or its refund, or its queued
// confirmation email, is), asks again every 3 seconds (up to 20 more times). The status is never
// worked out here: it is what the server says. A cancel answer or a re-read replaces the booking
// and bumps `requestId`, so a read that was already on its way cannot bring back an older one.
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

    // `background`: a re-read of a booking already on the page. Resolves with the booking, or
    // null when the read failed or was overtaken by a newer one.
    async function fetchOnce({ background = false } = {}) {
        const id = ++requestId;
        try {
            const data = await fetchBooking(getRef());
            if (!alive || id !== requestId) return null;
            show(data);
            return data;
        } catch (error) {
            if (!alive || id !== requestId) return null;
            // Only the email or a refund is still settling: a failed re-read (a 429, a dropped
            // connection) must not hide a booking that is already shown and not pending. Stop
            // asking quietly.
            // A 404 is different: the booking is gone, say so.
            const missing = error.response?.status === 404;
            if (!missing && background && booking.value && booking.value.status !== "pending") {
                return null;
            }
            state.value = missing ? "notFound" : "error";
            return null;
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

    // After giving up, after a 409/404 on cancel, or after a cancel with no answer: read again and
    // start counting again, keeping the page as it is. Resolves with the fresh booking.
    function checkAgain() {
        stop();
        polls = 0;
        gaveUp.value = false;
        return fetchOnce({ background: true });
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
