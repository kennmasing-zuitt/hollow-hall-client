<script setup>
    import PriceText from "../Price.vue";

    // Pinned to the bottom of the screen on phones: the price and the Book button.
    defineProps({
        label: { type: String, default: "Total" },
        amount: { type: Number, default: 0 },
        disabled: { type: Boolean, default: false },
        buttonText: { type: String, default: "Book tickets" },
    });
    defineEmits(["book"]);
</script>

<template>
    <div class="bookbar d-md-none">
        <div class="bookbar-price">
            <span class="label">{{ label }}</span>
            <PriceText class="bookbar-amount" :amount="amount" />
        </div>
        <button
            type="button"
            class="btn btn-primary bookbar-btn"
            :disabled="disabled"
            @click="$emit('book')"
        >
            {{ buttonText }}
        </button>
    </div>
</template>

<style scoped>
    .bookbar {
        position: fixed;
        right: 0;
        bottom: 0;
        left: 0;
        z-index: 40;
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 12px 24px;
        border-top: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .bookbar-price {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .bookbar-amount {
        color: var(--ah-white);
        font-size: 1rem;
    }
    .bookbar-btn {
        flex: 1;
        justify-content: center;
    }
</style>
