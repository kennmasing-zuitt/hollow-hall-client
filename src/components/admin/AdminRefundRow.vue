<script setup>
    // One refund in the organiser Refunds list. Wide screens show a table row; narrow ones stack
    // it into a card. The status is what the server says: the Retry button only asks, it never
    // changes the status by itself.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import DateTime from "../DateTime.vue";
    import RefundStatus from "../bookings/RefundStatus.vue";
    import { formatPrice } from "../../utils/format.js";
    import { canRetry, reasonLabel } from "../../utils/adminRefunds.js";

    const props = defineProps({
        refund: { type: Object, required: true },
        // A retry for this refund is under way.
        busy: { type: Boolean, default: false },
        // The server's message when the last retry was refused or failed.
        error: { type: String, default: "" },
    });
    defineEmits(["retry"]);

    const showRetry = computed(() => canRetry(props.refund));
</script>

<template>
    <li class="refund-item" data-test="admin-refund-row">
        <div class="refund-row">
            <RouterLink
                class="mono cell-ref"
                data-test="row-ref"
                :to="{ name: 'AdminBookingDetail', params: { ref: refund.ref } }"
            >
                {{ refund.ref }}
            </RouterLink>
            <span class="cell-buyer">
                <span data-test="row-name">{{ refund.name }}</span>
                <span class="cell-event" data-test="row-event">{{ refund.event.title }}</span>
            </span>
            <span class="mono cell-amount" data-test="row-amount">
                {{ formatPrice(refund.amount) }}
            </span>
            <span class="cell-reason" data-test="row-reason">{{ reasonLabel(refund.reason) }}</span>
            <RefundStatus class="cell-status" :status="refund.status" data-test="row-status" />
            <DateTime class="cell-date" :value="refund.updatedAt" data-test="row-date" />
            <span class="cell-action">
                <button
                    v-if="showRetry"
                    type="button"
                    class="btn btn-outline-light btn-sm"
                    data-test="retry-refund"
                    :disabled="busy"
                    :aria-label="`Retry refund for ${refund.ref}`"
                    @click="$emit('retry', refund.ref)"
                >
                    {{ busy ? "Retrying" : "Retry" }}
                </button>
            </span>
        </div>
        <p v-if="error" class="refund-error" role="alert" data-test="row-error">{{ error }}</p>
    </li>
</template>

<style scoped>
    .refund-item {
        border-bottom: 1px solid var(--ah-rule);
        list-style: none;
    }
    .refund-row {
        display: grid;
        /* The same seven columns as the header in AdminRefundsPage. */
        grid-template-columns:
            minmax(160px, 1.3fr) minmax(0, 1.6fr) minmax(90px, 0.8fr) minmax(110px, 1fr)
            minmax(130px, 1.1fr) minmax(150px, 1.3fr) minmax(90px, 0.7fr);
        align-items: center;
        gap: 16px;
        padding: 14px 8px;
        color: var(--ah-bone);
    }
    .cell-ref {
        color: var(--ah-bone);
        text-decoration: none;
    }
    .cell-ref:hover {
        color: var(--ah-signal);
        text-decoration: underline;
    }
    .cell-buyer {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .cell-event {
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
    .cell-date {
        color: var(--ah-ash);
    }
    .cell-action {
        text-align: right;
    }
    .refund-error {
        margin: 0;
        padding: 0 8px 14px;
        color: var(--ah-signal);
        font-size: 0.875rem;
    }

    /* Stacked: reference and status, then buyer and event, then amount and reason, then the date
       and the button. The table gets too tight below 1100px next to the side navigation. */
    @media (max-width: 1099.98px) {
        .refund-row {
            grid-template-columns: minmax(0, 1fr) auto;
            grid-template-areas:
                "ref status"
                "buyer buyer"
                "amount reason"
                "date action";
            gap: 6px 16px;
            padding: 16px 0;
        }
        .cell-ref {
            grid-area: ref;
        }
        .cell-status {
            grid-area: status;
        }
        .cell-buyer {
            grid-area: buyer;
        }
        .cell-amount {
            grid-area: amount;
        }
        .cell-reason {
            grid-area: reason;
            color: var(--ah-ash);
            text-align: right;
        }
        .cell-date {
            grid-area: date;
            font-size: 0.75rem;
        }
        .cell-action {
            grid-area: action;
        }
        .refund-error {
            padding: 0 0 16px;
        }
    }
</style>
