<script setup>
    // The refund state with a dot, like BookingStatus: Refund pending / Refunded / Refund failed.
    // Ash while it is pending, bone when done, signal when it failed. Green stays for a
    // confirmed booking only. A status the server does not send renders nothing.
    import { computed } from "vue";
    import { refundLabel } from "../lib/cancel.js";

    const props = defineProps({
        status: { type: String, required: true }, // pending | refunded | failed
    });

    const label = computed(() => refundLabel(props.status));
</script>

<template>
    <span
        v-if="label"
        class="label refund-status"
        :class="`refund-status--${status}`"
        data-test="refund-status"
    >
        <span class="refund-status-dot" aria-hidden="true"></span>
        <span>{{ label }}</span>
    </span>
</template>

<style scoped>
    .refund-status {
        display: inline-flex;
        align-items: center;
        gap: 12px;
    }
    .refund-status-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: currentColor;
    }
    .refund-status--pending {
        color: var(--ah-ash);
    }
    .refund-status--refunded {
        color: var(--ah-bone);
    }
    .refund-status--failed {
        color: var(--ah-signal);
    }
</style>
