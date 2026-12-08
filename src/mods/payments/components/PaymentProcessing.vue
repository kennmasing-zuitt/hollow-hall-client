<script setup>
    import { computed } from "vue";
    import { formatPrice } from "../../../lib/format.js";

    // Shown while the provider works. The page asks the server until it has an answer.
    const props = defineProps({
        method: { type: String, required: true },
        orderRef: { type: String, required: true },
        total: { type: Number, required: true },
        testMode: { type: Boolean, default: true },
    });

    const copy = computed(() =>
        props.method === "card"
            ? "Checking your card with your bank…"
            : `Finish paying in the ${props.method === "maya" ? "Maya" : "GCash"} app. Keep this page open…`,
    );
</script>

<template>
    <div class="pay-processing" role="status" aria-live="polite" data-test="payment-processing">
        <span class="pay-spinner" aria-hidden="true"></span>
        <h1 class="label-lg pay-processing-title">Processing payment</h1>
        <p class="pay-processing-copy">{{ copy }}</p>
        <p class="mono pay-processing-order">Order {{ orderRef }} · {{ formatPrice(total) }}</p>
        <p v-if="testMode" class="label pay-processing-test">Test payment</p>
    </div>
</template>

<style scoped>
    .pay-processing {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 96px 0;
        text-align: center;
    }
    .pay-spinner {
        width: 40px;
        height: 40px;
        border: 2px solid var(--ah-rule);
        border-top-color: var(--ah-primary);
        border-radius: 50%;
        animation: pay-spin 1s linear infinite;
    }
    .pay-processing-title {
        margin: 32px 0 12px;
        color: var(--ah-bone);
    }
    .pay-processing-copy {
        max-width: 60ch;
        margin: 0;
    }
    .pay-processing-order {
        margin: 24px 0 0;
        color: var(--ah-ash);
    }
    .pay-processing-test {
        margin: 12px 0 0;
        color: var(--ah-signal);
    }
    @keyframes pay-spin {
        to {
            transform: rotate(360deg);
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .pay-spinner {
            animation: none;
        }
    }
</style>
