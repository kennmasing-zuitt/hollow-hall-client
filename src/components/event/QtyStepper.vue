<script setup>
    import { computed } from "vue";
    import { clampQty, MAX_QTY, MIN_QTY } from "../../mods/bookings/lib/booking.js";

    // One quantity: `min` (1 by default) to `max`, and never above `ceiling` (6 tickets by
    // default; the Skybox party size raises it to the box size). `label` and `noun` name it for
    // screen readers. size="sm" is the 118 x 38 stepper in the event page ticket rows; size="vip"
    // is the 118 x 40 one on the VIP tickets page.
    const props = defineProps({
        modelValue: { type: Number, required: true },
        min: { type: Number, default: MIN_QTY },
        size: { type: String, default: "md" },
        max: { type: Number, default: MAX_QTY },
        ceiling: { type: Number, default: MAX_QTY },
        label: { type: String, default: "Quantity" },
        noun: { type: String, default: "tickets" },
        disabled: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:modelValue"]);

    const top = computed(() => Math.min(props.max, props.ceiling));
    const value = computed(() => clampQty(props.modelValue, top.value, props.min));
    const atMin = computed(() => value.value <= props.min);
    const atMax = computed(() => value.value >= top.value);

    const change = (step) =>
        emit("update:modelValue", clampQty(value.value + step, top.value, props.min));
</script>

<template>
    <div
        class="stepper"
        :class="{ 'stepper--sm': size === 'sm', 'stepper--vip': size === 'vip' }"
        role="group"
        :aria-label="label"
    >
        <button
            type="button"
            class="stepper-btn"
            :aria-label="`Fewer ${noun}`"
            :disabled="disabled || atMin"
            @click="change(-1)"
        >
            −
        </button>
        <output class="stepper-value mono" aria-live="polite">{{ value }}</output>
        <button
            type="button"
            class="stepper-btn"
            :aria-label="`More ${noun}`"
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
    /* Figma 39-644: 118 x 38, cells 38 wide with a hairline between them. VIP (97-2846): 118 x 40. */
    .stepper--sm,
    .stepper--vip {
        box-sizing: border-box;
        width: 118px;
        height: 38px;
        background: var(--ah-ink);
    }
    .stepper--vip {
        height: 40px;
    }
    .stepper--sm .stepper-btn,
    .stepper--vip .stepper-btn {
        flex: none;
        width: 38px;
        height: 36px;
        font-size: 1rem;
    }
    .stepper--vip .stepper-btn {
        height: 38px;
    }
    .stepper--sm .stepper-value,
    .stepper--vip .stepper-value {
        flex: 1;
        min-width: 0;
        font-size: 0.875rem;
    }
</style>
