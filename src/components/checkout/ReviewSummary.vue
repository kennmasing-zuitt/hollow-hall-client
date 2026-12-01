<script setup>
    import PriceText from "../Price.vue";

    // The ticket-summary stub. The lines and the total come from the server, as sent:
    // nothing is added up or multiplied in the browser.
    defineProps({
        lines: { type: Array, required: true },
        total: { type: Number, required: true },
    });
</script>

<template>
    <aside class="ticket-summary" aria-label="Order summary">
        <div class="label">Order summary /</div>
        <div class="ts-lines mono">
            <div v-for="line in lines" :key="line.label" class="ts-line">
                <span>{{ line.label }}</span>
                <PriceText :amount="line.amount" />
            </div>
        </div>
        <div class="ts-total">
            <span class="label">Total</span>
            <span class="ts-total-value" data-test="review-total"
                ><PriceText :amount="total"
            /></span>
        </div>
        <p class="ts-note mono">All-in price. Fees included.</p>
    </aside>
</template>
