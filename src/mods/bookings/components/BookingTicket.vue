<script setup>
    // The ticket stub (Figma 51-1306, 51-2854): event, date, venue and the QR code. The code shows
    // only for a confirmed booking. A VIP booking gets the brass label and thin brass border.
    import { computed } from "vue";
    import DateTime from "../../../components/ui/DateTime.vue";
    import BookingStatus from "./BookingStatus.vue";
    import BookingQr from "./BookingQr.vue";
    import { formatTime } from "../../../lib/format.js";
    import { bookingHeadline } from "../lib/myBookings.js";
    import { hasVip } from "../lib/lines.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    const vip = computed(() => hasVip(props.booking));
    const title = computed(() => bookingHeadline(props.booking.event));
    const gatesLabel = computed(() => props.booking.event.doorsLabel || "Doors");
    const gates = computed(() =>
        formatTime(props.booking.event.doorsAt || props.booking.event.startsAt),
    );
    const note = computed(
        () =>
            ({
                pending: "Payment being checked. Your code shows here when it is confirmed.",
                failed: "Your payment was not completed, so these tickets are not booked.",
                cancelled: "This booking was cancelled.",
            })[props.booking.status] ?? "",
    );
</script>

<template>
    <article class="booking-ticket" :class="{ 'vip-line': vip }" data-test="booking-ticket">
        <div class="booking-ticket-top">
            <div class="booking-ticket-head">
                <span class="label" :class="{ 'vip-label': vip }">Admit one</span>
                <BookingStatus :status="booking.status" short />
            </div>
            <h1 class="booking-ticket-title">{{ title }}</h1>
            <p class="mono booking-ticket-line">
                <DateTime :value="booking.event.startsAt" :with-time="false" />
                · {{ gatesLabel }} {{ gates }}
            </p>
            <p class="mono booking-ticket-venue">{{ booking.event.venue }}</p>
        </div>
        <div class="booking-ticket-bottom">
            <template v-if="booking.status === 'confirmed' && booking.qrCode">
                <BookingQr :payload="booking.qrCode" :reference="booking.ref" />
                <p class="mono booking-ticket-caption">Show at the gate · {{ booking.ref }}</p>
            </template>
            <p v-else class="booking-ticket-note">{{ note }}</p>
        </div>
    </article>
</template>

<style scoped>
    .booking-ticket {
        border: 1px solid var(--ah-rule); /* brass comes from .vip-line */
        background: var(--ah-stage);
    }
    .booking-ticket-top {
        padding: 32px 32px 30px;
    }
    .booking-ticket-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        color: var(--ah-ash);
    }
    .booking-ticket-title {
        margin: 11px 0 12px;
        color: var(--ah-white);
        font: 400 1.5rem/1.15 var(--ah-font-sans);
        letter-spacing: -0.01em;
        text-transform: uppercase;
    }
    .booking-ticket-line,
    .booking-ticket-venue {
        margin: 0;
    }
    .booking-ticket-line :deep(time) {
        font: inherit;
        letter-spacing: inherit;
    }
    .booking-ticket-venue {
        margin-top: 10px;
        color: var(--ah-ash);
    }
    .booking-ticket-bottom {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        padding: 32px;
        border-top: 1px dashed var(--ah-ash); /* lighter than the rule, so it shows */
    }
    .booking-ticket-caption {
        margin: 0;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .booking-ticket-note {
        margin: 0;
        text-align: center;
    }
    @media (max-width: 767.98px) {
        .booking-ticket-top,
        .booking-ticket-bottom {
            padding: 24px;
        }
    }
    @media (max-width: 575.98px) {
        /* The Figma title and caption fit on one line at 390 (card 342px, 294px inside). A longer
           one wraps inside the card instead of running out of it. */
        .booking-ticket-title {
            font-size: 1.375rem;
            overflow-wrap: anywhere;
        }
        .booking-ticket-caption {
            font-size: 0.75rem;
            letter-spacing: 0.04em;
            overflow-wrap: anywhere;
        }
    }
</style>
