<script setup>
    import { computed } from "vue";
    import { clampQty, MAX_QTY, MIN_QTY } from "../../utils/booking.js";

    // One quantity for the chosen tier: 1 to `max` (6 at most).
    const props = defineProps({
        modelValue: { type: Number, required: true },
        max: { type: Number, default: MAX_QTY },
        disabled: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:modelValue"]);

    const value = computed(() => clampQty(props.modelValue, props.max));
    const atMin = computed(() => value.value <= MIN_QTY);
    const atMax = computed(() => value.value >= Math.min(props.max, MAX_QTY));

    const change = (step) => emit("update:modelValue", clampQty(value.value + step, props.max));
</script>

<template>
    <div class="stepper" role="group" aria-label="Quantity">
        <button
            type="button"
            class="stepper-btn"
            aria-label="Fewer tickets"
            :disabled="disabled || atMin"
            @click="change(-1)"
        >
            −
        </button>
        <output class="stepper-value mono" aria-live="polite">{{ value }}</output>
        <button
            type="button"
            class="stepper-btn"
            aria-label="More tickets"
            :disabled="disabled || atMax"
            @click="change(1)"
        >
            +
        </button>
    </div>
</template>

<style scoped>
    .stepper {
        display: inline-flex;
        align-items: stretch;
        border: 1px solid var(--ah-rule);
    }
    .stepper-btn {
        width: 44px;
        height: 44px;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
        font: 400 1.25rem/1 var(--ah-font-mono);
        transition: color 0.3s ease-out;
    }
    .stepper-btn:hover:not(:disabled) {
        color: var(--ah-signal);
    }
    .stepper-btn:disabled {
        color: var(--ah-rule);
    }
    .stepper-value {
        min-width: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-right: 1px solid var(--ah-rule);
        border-left: 1px solid var(--ah-rule);
        color: var(--ah-white);
        font-size: 1rem;
    }
</style>
