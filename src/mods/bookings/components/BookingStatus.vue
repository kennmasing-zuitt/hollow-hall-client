<script setup>
    // The booking status label with a dot (DESIGN.md "status-confirmed"). It is read out when
    // it changes, so "Processing" turning into "Booking confirmed" is heard too.
    import { computed } from "vue";

    const props = defineProps({
        status: { type: String, required: true }, // pending | confirmed | failed | cancelled
        // false in lists: only a single status that can change is read out.
        live: { type: Boolean, default: true },
        // The short words of the list and the ticket card: "Confirmed", not "Booking confirmed".
        short: { type: Boolean, default: false },
    });

    const LABELS = {
        confirmed: "Booking confirmed",
        pending: "Processing",
        failed: "Payment not completed",
        cancelled: "Cancelled",
    };
    const SHORT_LABELS = {
        confirmed: "Confirmed",
        pending: "Processing",
        failed: "Not completed",
        cancelled: "Cancelled",
    };
    const label = computed(() => (props.short ? SHORT_LABELS : LABELS)[props.status] ?? "");
</script>

<template>
    <div
        class="label booking-status"
        :class="`booking-status--${status}`"
        :role="live ? 'status' : null"
        :aria-live="live ? 'polite' : null"
    >
        <span class="booking-status-dot" aria-hidden="true"></span>
        <span>{{ label }}</span>
    </div>
</template>

<style scoped>
    .booking-status {
        display: inline-flex;
        align-items: center;
        gap: 12px;
    }
    .booking-status-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: currentColor;
    }
    .booking-status--confirmed {
        color: var(--ah-success);
    }
    .booking-status--pending {
        color: var(--ah-ash);
    }
    .booking-status--cancelled {
        color: var(--ah-ash);
    }
    .booking-status--failed {
        color: var(--ah-signal);
    }
</style>
