<script setup>
    import { computed } from "vue";
    import { useMediaQuery } from "../../../lib/useMediaQuery.js";
    import {
        COMING_SOON,
        METHOD_HINTS,
        METHOD_LABELS,
        METHOD_ORDER,
        METHOD_SHORT_NAMES,
        usableMethods,
    } from "../lib/payment.js";

    // The ways to pay, as one radio group: GCash, Maya and card, always. The server says which
    // work now (`methods` of GET /holds/:id/payment-options); the others read "Coming soon" and
    // turn on by themselves when the server lists them. `cardReady` is false when this build has
    // no card form for the provider.
    const props = defineProps({
        methods: { type: Array, required: true },
        cardReady: { type: Boolean, default: true },
        modelValue: { type: String, default: "" },
        disabled: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:modelValue"]);

    const narrow = useMediaQuery("(max-width: 575.98px)");
    const usable = computed(() => usableMethods(props.methods, props.cardReady));
    const hintOf = (method) => {
        if (!usable.value.includes(method)) return COMING_SOON;
        const hint = METHOD_HINTS[method];
        return hint ? (narrow.value ? hint.short : hint.long) : "";
    };
    const nameOf = (method) => (narrow.value ? METHOD_SHORT_NAMES[method] : METHOD_LABELS[method]);
    const options = computed(() =>
        METHOD_ORDER.map((method) => ({
            method,
            id: `pay-${method}`,
            off: !usable.value.includes(method),
        })),
    );
</script>

<template>
    <fieldset class="pay-methods" :disabled="disabled">
        <legend class="label pay-legend">Pay with /</legend>
        <label
            v-for="option in options"
            :key="option.method"
            class="pay-method"
            :class="{ 'is-selected': modelValue === option.method, 'is-off': option.off }"
        >
            <input
                class="pay-radio"
                type="radio"
                name="pay-method"
                :value="option.method"
                :checked="modelValue === option.method"
                :disabled="option.off"
                @change="emit('update:modelValue', option.method)"
            />
            <span class="pay-dot" aria-hidden="true"></span>
            <span class="pay-name">{{ nameOf(option.method) }}</span>
            <span class="pay-hint mono">{{ hintOf(option.method) }}</span>
        </label>
    </fieldset>
</template>

<style scoped>
    .pay-methods {
        min-width: 0;
        margin: 0;
        padding: 0;
        border: 0;
    }
    .pay-legend {
        float: none;
        width: auto;
        margin-bottom: 32px;
        padding: 0;
    }
    .pay-method {
        position: relative;
        display: flex;
        align-items: center;
        gap: 16px;
        height: 68px;
        padding: 0 20px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-ink);
        cursor: pointer;
    }
    .pay-method + .pay-method {
        margin-top: 12px;
    }
    .pay-method.is-selected {
        border-color: var(--ah-primary);
        background: var(--ah-stage);
    }
    .pay-method.is-off {
        cursor: default;
        opacity: 0.55;
    }
    .pay-method.is-off .pay-radio {
        cursor: default;
    }
    .pay-radio {
        position: absolute;
        opacity: 0;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        cursor: pointer;
    }
    .pay-method:has(.pay-radio:focus-visible) {
        outline: 2px solid var(--ah-signal);
        outline-offset: 3px;
    }
    .pay-dot {
        flex: none;
        width: 16px;
        height: 16px;
        border: 1px solid var(--ah-ash);
        border-radius: 50%;
    }
    .is-selected .pay-dot {
        border-color: var(--ah-primary);
        background: var(--ah-primary);
    }
    .pay-name {
        color: var(--ah-bone);
        font-size: 1rem;
    }
    .pay-hint {
        margin-left: auto;
        color: var(--ah-ash);
        text-align: right;
    }
</style>
