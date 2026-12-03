<script setup>
    // The booking status as a dot and a small label (Figma 80-2463). Green only for a confirmed
    // booking (booking history is allowed to use it in DESIGN.md). A message waiting for a reply
    // has a red dot; an enquiry and a pending booking a white one; a cancelled one is all ash.
    import { computed } from "vue";
    import { statusLabel } from "../../utils/adminBookings.js";

    const props = defineProps({
        status: { type: String, required: true },
    });

    const text = computed(() => statusLabel(props.status) || props.status);
</script>

<template>
    <span class="label booking-status" :class="`is-${status}`">
        <span class="booking-dot" aria-hidden="true" />
        {{ text }}
    </span>
</template>

<style scoped>
    .booking-status {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
    }
    .booking-dot {
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--ah-ash);
    }
    .booking-status.is-confirmed {
        color: var(--ah-success);
    }
    .booking-status.is-confirmed .booking-dot {
        background: var(--ah-success);
    }
    .booking-status.is-message {
        color: var(--ah-bone);
    }
    .booking-status.is-message .booking-dot {
        background: var(--ah-signal);
    }
    .booking-status.is-enquiry,
    .booking-status.is-pending {
        color: var(--ah-bone);
    }
    .booking-status.is-enquiry .booking-dot,
    .booking-status.is-pending .booking-dot {
        background: var(--ah-white);
    }
    .booking-status.is-cancelled,
    .booking-status.is-cancelled .booking-dot {
        color: var(--ah-ash);
    }
    .booking-status.is-cancelled .booking-dot {
        background: var(--ah-ash);
    }
</style>
