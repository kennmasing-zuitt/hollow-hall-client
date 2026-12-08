<script setup>
    import PriceText from "../../../components/ui/Price.vue";

    // Pinned to the bottom of the screen on phones: "From" with the lowest price, and Book.
    // It only shows while the panel's own Book button is out of view (`visible`).
    defineProps({
        label: { type: String, default: "From" },
        amount: { type: Number, default: 0 },
        disabled: { type: Boolean, default: false },
        buttonText: { type: String, default: "Book tickets" },
        visible: { type: Boolean, default: true },
    });
    defineEmits(["book"]);
</script>

<template>
    <div v-show="visible" class="bookbar d-md-none" :class="{ visible }">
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
    /* Figma 39-1043: hairline on top, FROM over the price, button x 96-366 (270 wide), 56 high. */
    .bookbar {
        position: fixed;
        right: 0;
        bottom: 0;
        left: 0;
        z-index: 40;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0;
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
        flex: 0 0 270px;
        margin-left: auto;
        height: 56px;
        justify-content: center;
    }
</style>
