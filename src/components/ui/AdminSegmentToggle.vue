<script setup>
    // BUYERS / ATTENDEES (Figma 80-2463): two joined buttons, the active one filled bone.
    // `options` is [{ key, label, disabled? }]. The parent owns the selection (v-model).
    defineProps({
        modelValue: { type: String, required: true },
        options: { type: Array, required: true },
        label: { type: String, default: "View" },
    });
    defineEmits(["update:modelValue"]);
</script>

<template>
    <div class="segment-toggle" role="group" :aria-label="label" data-test="segment-toggle">
        <button
            v-for="option in options"
            :key="option.key"
            type="button"
            class="label segment-item"
            :class="{ 'is-active': option.key === modelValue }"
            :aria-pressed="option.key === modelValue"
            :disabled="option.disabled || undefined"
            @click="$emit('update:modelValue', option.key)"
        >
            {{ option.label }}
        </button>
    </div>
</template>

<style scoped>
    .segment-toggle {
        display: inline-flex;
        flex: none;
        height: 36px;
        border: 1px solid var(--ah-rule);
    }
    .segment-item {
        padding: 0 15px;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
        white-space: nowrap;
    }
    .segment-item:hover:not(:disabled) {
        color: var(--ah-signal);
    }
    .segment-item:disabled {
        color: var(--ah-ash);
        cursor: not-allowed;
    }
    .segment-item.is-active {
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .segment-item:focus-visible {
        outline: 2px solid var(--ah-signal);
        outline-offset: -2px;
    }
    @media (max-width: 767.98px) {
        .segment-item {
            padding: 0 12px;
        }
    }
</style>
