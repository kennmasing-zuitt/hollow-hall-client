<script setup>
    import ReviewSummary from "../checkout/ReviewSummary.vue";
    import TestModeNote from "./TestModeNote.vue";

    // The order summary with the pay button. The lines and the total come from the server.
    // On a phone the button is a full-width bar pinned to the bottom of the screen.
    defineProps({
        lines: { type: Array, required: true },
        total: { type: Number, required: true },
        providerLabel: { type: String, default: "" },
        testMode: { type: Boolean, default: true },
    });
</script>

<template>
    <div class="pay-summary">
        <ReviewSummary :lines="lines" :total="total" />
        <div class="pay-action"><slot /></div>
        <p class="label pay-secure">Secure checkout · {{ providerLabel }}</p>
        <TestModeNote v-if="testMode" class="pay-test" />
    </div>
</template>

<style scoped>
    .pay-summary {
        padding: 32px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .pay-summary :deep(.ticket-summary) {
        padding: 0;
        border: 0;
        background: none;
    }
    .pay-action {
        margin-top: 24px;
    }
    .pay-action :deep(.btn) {
        justify-content: center;
        width: 100%;
    }
    .pay-secure {
        margin: 24px 0 0;
    }
    .pay-test {
        margin-top: 12px;
    }
    @media (max-width: 767.98px) {
        .pay-summary {
            padding: 24px;
        }
        .pay-action {
            position: fixed;
            right: 0;
            bottom: 0;
            left: 0;
            z-index: 1030;
            margin: 0;
            padding: 12px 24px;
            border-top: 1px solid var(--ah-rule);
            background: var(--ah-ink);
        }
    }
</style>
