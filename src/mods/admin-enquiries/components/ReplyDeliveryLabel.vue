<script setup>
    // The delivery state of one reply as a dot and a small label. Sent means the mail server
    // accepted the email, not that the buyer read it. No green (DESIGN.md keeps success for
    // confirmed bookings): Queued and Sent are ash, Failed is the signal red.
    import { computed } from "vue";
    import { deliveryLabel } from "../lib/adminEnquiries.js";

    const props = defineProps({
        status: { type: String, required: true },
    });

    const text = computed(() => deliveryLabel(props.status) || props.status);
</script>

<template>
    <span class="label reply-delivery" :class="`is-${status}`">
        <span class="reply-dot" aria-hidden="true" />
        {{ text }}
    </span>
</template>

<style scoped>
    .reply-delivery {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        color: var(--ah-ash);
    }
    .reply-dot {
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--ah-ash);
    }
    .reply-delivery.is-sent {
        color: var(--ah-bone);
    }
    .reply-delivery.is-failed {
        color: var(--ah-signal);
    }
    .reply-delivery.is-failed .reply-dot {
        background: var(--ah-signal);
    }
</style>
