<script setup>
    import { computed } from "vue";
    import { totalFor } from "../../utils/booking.js";
    import PriceText from "../Price.vue";

    // The VIP ticket-summary stub: "n × tier", the total and Continue to checkout.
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
        <div v-if="tier" class="vip-summary-line mono">
            <span>{{ qty }} × {{ tier.name }}</span>
            <PriceText :amount="total" />
        </div>
        <div class="vip-line vip-summary-divider" aria-hidden="true"></div>
        <div class="ts-total">
            <span class="label">Total</span>
            <span class="ts-total-value" data-test="vip-total"><PriceText :amount="total" /></span>
        </div>
        <p class="ts-note mono">All-in price. Fees included.</p>
        <!-- On a phone the pinned bar continues instead, so one red button is in view. -->
        <button
            type="button"
            class="btn btn-primary vip-summary-btn d-none d-md-flex"
            data-test="vip-continue"
            :disabled="disabled || !tier"
            @click="$emit('continue')"
        >
            Continue to checkout
        </button>
        <p class="ts-note mono">You will be asked to sign in before you pay.</p>
    </aside>
</template>

<style scoped>
    .vip-summary-line {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        margin-top: 16px;
    }
    .vip-summary-divider {
        height: 0;
        margin: 20px 0 0;
        border: solid var(--ah-rule);
        border-width: 1px 0 0;
    }
    .vip-summary-btn {
        width: 100%;
        justify-content: center;
        margin-top: 20px;
    }
</style>
