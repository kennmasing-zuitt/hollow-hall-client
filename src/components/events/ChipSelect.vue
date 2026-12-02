<script setup>
    import { computed } from "vue";

    // A native <select> that looks like a chip: "PRICE ▾", or "AREA: METRO MANILA ▾" once a value
    // is chosen. The select sits invisibly over the text, so keyboard and screen readers get the
    // real control.
    const props = defineProps({
        modelValue: { type: String, default: "" },
        // [{ value, label }]
        options: { type: Array, default: () => [] },
        label: { type: String, required: true },
        id: { type: String, required: true },
        // chip: bordered 36 px chip. plain: bare mono text (the SORT control). outline: the
        // outlined 390 px button.
        variant: {
            type: String,
            default: "chip",
            validator: (value) => ["chip", "plain", "outline"].includes(value),
        },
    });
    const emit = defineEmits(["update:modelValue"]);

    // The chosen option, or the stored value when the option list has not arrived yet.
    const chosen = computed(() => {
        if (!props.modelValue) return "";
        const found = props.options.find((option) => option.value === props.modelValue);
        return found ? found.label : props.modelValue;
    });
    // The outlined phone button says just the choice ("SOONEST ▾").
    const shown = computed(() => {
        if (!chosen.value) return props.label;
        return props.variant === "outline" ? chosen.value : `${props.label}: ${chosen.value}`;
    });
    // Keep a chosen value in the list even before the real options are known.
    const list = computed(() =>
        props.modelValue && !props.options.some((option) => option.value === props.modelValue)
            ? [{ value: props.modelValue, label: props.modelValue }, ...props.options]
            : props.options,
    );
</script>

<template>
    <div
        class="chip-select"
        :class="[`chip-select--${variant}`, { 'chip-filter': variant === 'chip' }]"
    >
        <span class="chip-select-text" aria-hidden="true">
            {{ shown }}
            <span class="chip-select-caret">▾</span>
        </span>
        <select
            :id="id"
            class="chip-select-input"
            :aria-label="label"
            :value="modelValue"
            @change="emit('update:modelValue', $event.target.value)"
        >
            <option v-for="option in list" :key="option.value" :value="option.value">
                {{ option.label }}
            </option>
        </select>
    </div>
</template>

<style scoped>
    .chip-select {
        position: relative;
        display: inline-flex;
        align-items: center;
        height: 36px;
        padding: 0 15px;
        color: var(--ah-bone);
        font: 500 0.75rem/1 var(--ah-font-label);
        letter-spacing: 0.3em;
        text-transform: uppercase;
        white-space: nowrap;
    }
    .chip-select--chip {
        background: var(--ah-ink);
    }
    .chip-select--plain {
        padding: 0;
    }
    .chip-select--outline {
        width: 100%;
        justify-content: center;
        height: 40px;
        border: 1px solid var(--ah-rule);
    }
    .chip-select-caret {
        margin-left: 0.4em;
        font-size: 0.625rem;
    }
    .chip-select-input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: 0;
        cursor: pointer;
        /* Native option list in the page colours. */
        color-scheme: dark;
    }
    .chip-select:focus-within {
        outline: 2px solid var(--ah-signal);
        outline-offset: 2px;
    }
</style>
