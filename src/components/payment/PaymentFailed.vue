<script setup>
    import { computed } from "vue";
    import { formatCountdown } from "../../mods/checkout/lib/hold.js";
    import { methodLabel, methodShortLabel } from "../../utils/payment.js";

    // Shown above the form when a payment did not go through. The hold keeps running.
    const props = defineProps({
        method: { type: String, required: true },
        reason: { type: String, required: true },
        // Milliseconds of the hold that are left.
        remainingMs: { type: Number, default: 0 },
    });

    const shortName = computed(() => methodShortLabel(props.method));
    const time = computed(() => formatCountdown(props.remainingMs));
</script>

<template>
    <div class="pay-failed" role="alert" data-test="payment-failed">
        <p class="label pay-failed-title">{{ shortName }} payment failed</p>
        <p class="pay-failed-copy">
            You weren't charged. Your tickets are still held for {{ time }}. Try again, or pick
            another way to pay.
        </p>
        <p class="mono pay-failed-reason">Reason from {{ methodLabel(method) }}: {{ reason }}</p>
    </div>
</template>

<style scoped>
    .pay-failed {
        margin-bottom: 40px;
        padding: 20px 24px;
        border-left: 3px solid var(--ah-signal);
        background: var(--ah-stage);
    }
    .pay-failed-title {
        margin: 0 0 12px;
        color: var(--ah-signal);
    }
    .pay-failed-copy {
        margin: 0;
        color: var(--ah-white);
    }
    .pay-failed-reason {
        margin: 12px 0 0;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
</style>
