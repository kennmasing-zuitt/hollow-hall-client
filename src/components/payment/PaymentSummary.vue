<script setup>
    import ReviewSummary from "../../mods/checkout/components/ReviewSummary.vue";

    // The order summary with the pay button (Figma 46-1280, 43-1036). The lines and the
    // total come from the server. The button stays inside the panel on every screen size.
    defineProps({
        lines: { type: Array, required: true },
        total: { type: Number, required: true },
        providerLabel: { type: String, default: "" },
    });
</script>

<template>
    <div class="pay-summary" data-test="summary-panel">
        <ReviewSummary :lines="lines" :total="total" />
        <div class="pay-action"><slot /></div>
        <p class="mono pay-secure" data-test="pay-secure">Secure checkout · {{ providerLabel }}</p>
    </div>
</template>

<style scoped>
    /* Same measures as CheckoutSummary (step 01): 440px wide, 32px padding, button 374 x 56. */
    .pay-summary {
        box-sizing: border-box;
        padding: 32px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .pay-summary :deep(.ticket-summary) {
        padding: 0;
        border: 0;
        background: none;
    }
    .pay-summary :deep(.ts-lines) {
        gap: 14px;
        margin-top: 17px;
        padding-bottom: 17px;
    }
    .pay-summary :deep(.ts-total) {
        margin-top: 15px;
    }
    .pay-action {
        margin-top: 17px;
    }
    .pay-action :deep(.btn) {
        justify-content: center;
        width: 100%;
        height: 56px;
    }
    .pay-secure {
        margin: 17px 0 0;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    @media (max-width: 767.98px) {
        .pay-summary {
            padding: 24px;
        }
        /* The 292px button keeps "PAY ₱2,500 WITH GCASH" on one line (Figma 43-1036). */
        .pay-action :deep(.btn) {
            padding-inline: 12px;
            letter-spacing: 0.18em;
        }
    }
</style>
