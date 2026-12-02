<script setup>
    import { computed } from "vue";
    import { totalFor } from "../../utils/booking.js";
    import PriceText from "../Price.vue";

    // The VIP ticket-summary stub: "n × tier", merch pack, delivery, the total and Continue.
    // TODO(EBS-34): the merch pack and delivery lines are static until the tier carries them.
    const props = defineProps({
        tier: { type: Object, default: null },
        qty: { type: Number, default: 1 },
        disabled: { type: Boolean, default: false },
    });
    defineEmits(["continue"]);

    const total = computed(() => totalFor(props.tier, props.qty));
</script>

<template>
    <aside class="ticket-summary vip-summary" aria-label="Your VIP night">
        <div class="label vip-label">Your VIP night /</div>
        <div class="vip-summary-lines">
            <div v-if="tier" class="vip-summary-line mono">
                <span>{{ qty }} × {{ tier.name }}</span>
                <PriceText :amount="total" />
            </div>
            <div class="vip-summary-line mono">
                <span>Merch pack</span>
                <span>Included</span>
            </div>
            <div class="vip-summary-line mono">
                <span>Delivery · e-ticket</span>
                <PriceText :amount="0" />
            </div>
        </div>
        <div class="vip-summary-divider" aria-hidden="true"></div>
        <div class="ts-total">
            <span class="label">Total</span>
            <span class="ts-total-value" data-test="vip-total"><PriceText :amount="total" /></span>
        </div>
        <p class="ts-note mono">All-in price. Fees included.</p>
        <button
            type="button"
            class="btn btn-primary vip-summary-btn"
            data-test="vip-continue"
            :disabled="disabled || !tier"
            @click="$emit('continue')"
        >
            Continue to payment
        </button>
        <p class="ts-note vip-summary-note">You won't be charged yet.</p>
    </aside>
</template>

<style scoped>
    .vip-summary-lines {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin-top: 14px;
    }
    .vip-summary-line {
        display: flex;
        justify-content: space-between;
        gap: 16px;
    }
    /* Figma: a dashed hairline, the same as the other ticket summaries (not brass). */
    .vip-summary-divider {
        height: 0;
        margin: 17px 0 0;
        border-top: 1px dashed var(--ah-rule);
    }
    .vip-summary .ts-total {
        margin-top: 16px;
    }
    .vip-summary-note {
        font: 400 0.9375rem/1.4 var(--ah-font-sans);
    }
    .vip-summary-btn {
        width: 100%;
        justify-content: center;
        margin-top: 16px;
    }
</style>
