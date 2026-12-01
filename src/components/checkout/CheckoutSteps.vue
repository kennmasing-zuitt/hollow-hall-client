<script setup>
    // Tempo marks for the checkout steps: short ticks, the active one longer and red.
    defineProps({
        // 1 Tickets, 2 Payment, 3 Done
        current: { type: Number, default: 1 },
    });

    const steps = ["Tickets", "Payment", "Done"];
</script>

<template>
    <ol class="checkout-steps" aria-label="Checkout steps">
        <li
            v-for="(name, index) in steps"
            :key="name"
            class="label checkout-step"
            :class="{ 'is-active': index + 1 === current }"
            :aria-current="index + 1 === current ? 'step' : undefined"
        >
            <span class="checkout-tick" aria-hidden="true"></span>
            {{ String(index + 1).padStart(2, "0") }} {{ name }}
        </li>
    </ol>
</template>

<style scoped>
    .checkout-steps {
        display: flex;
        gap: 24px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .checkout-tick {
        display: block;
        width: 24px;
        height: 1px;
        margin-bottom: 12px;
        background: var(--ah-rule);
    }
    .is-active {
        color: var(--ah-bone);
    }
    .is-active .checkout-tick {
        width: 48px;
        height: 2px;
        background: var(--ah-primary);
    }
</style>
