<script setup>
    import ReviewSummary from "./ReviewSummary.vue";

    // The right column of checkout step 01: the order summary, CONTINUE and a line saying nothing
    // is charged yet. The panel sticks to the top while the ticket list scrolls (Figma 42-827).
    // The lines and the total come from the server, as sent.
    defineProps({
        lines: { type: Array, required: true },
        total: { type: Number, required: true },
        // Nothing to pay for yet (no tickets chosen), or the page is busy.
        disabled: { type: Boolean, default: false },
    });
    defineEmits(["continue"]);
</script>

<template>
    <div class="panel" data-test="summary-panel">
        <ReviewSummary class="panel-summary" :lines="lines" :total="total" />
        <button
            type="button"
            class="btn btn-primary panel-continue"
            :disabled="disabled"
            @click="$emit('continue')"
        >
            Continue to payment
        </button>
        <p class="panel-note">You won't be charged yet.</p>
    </div>
</template>

<style scoped>
    /* Figma 42-827: 440px wide, 32px padding, CONTINUE 374 x 56. The panel box is the summary
       box; the button and the note sit inside it. */
    .panel {
        position: sticky;
        top: 24px;
        box-sizing: border-box;
        padding: 32px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .panel-summary.ticket-summary {
        padding: 0;
        border: 0;
        background: none;
    }
    /* Spacing measured from Figma 42-827 (the shared summary is a little looser). */
    .panel-summary :deep(.ts-lines) {
        gap: 14px;
        margin-top: 17px;
        padding-bottom: 17px;
    }
    .panel-summary :deep(.ts-total) {
        margin-top: 15px;
    }
    .panel-continue {
        justify-content: center;
        width: 100%;
        height: 56px;
        margin-top: 17px;
    }
    .panel-note {
        margin: 18px 0 0;
        color: var(--ah-ash);
        font: 400 0.875rem/1.4 var(--ah-font-sans);
    }
    @media (max-width: 767.98px) {
        .panel {
            position: static;
            padding: 24px;
        }
    }
</style>
