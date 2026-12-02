<script setup>
    // A label with a red switch at the right. Optional hint text goes in the default slot, under
    // the label. Attributes (data-test, aria-describedby, disabled) land on the switch itself.
    import { useId } from "vue";

    defineOptions({ inheritAttrs: false });
    defineProps({
        modelValue: { type: Boolean, default: false },
        label: { type: String, required: true },
    });
    defineEmits(["update:modelValue"]);

    const id = useId();
</script>

<template>
    <div class="toggle-row">
        <label class="toggle-row-name" :for="id">{{ label }}</label>
        <div class="form-check form-switch toggle-row-switch">
            <input
                :id="id"
                class="form-check-input"
                type="checkbox"
                role="switch"
                :checked="modelValue"
                v-bind="$attrs"
                @change="$emit('update:modelValue', $event.target.checked)"
            />
        </div>
        <div v-if="$slots.default" class="toggle-row-hint"><slot /></div>
    </div>
</template>

<style scoped>
    .toggle-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 4px 24px;
        min-height: 26px;
        margin-bottom: 16px;
    }
    .toggle-row-name {
        color: var(--ah-bone);
        font: 400 1rem/1.3 var(--ah-font-sans);
    }
    .toggle-row-hint {
        grid-column: 1;
        color: var(--ah-ash);
        font-size: 0.875rem;
    }
    .toggle-row-switch {
        grid-row: 1 / span 2;
        grid-column: 2;
        margin: 0;
        min-height: 0;
    }
    .toggle-row-switch .form-check-input {
        width: 2.75rem;
        height: 1.5rem;
        margin: 0;
        border-color: var(--ah-rule);
        background-color: var(--ah-stage);
        cursor: pointer;
    }
    .toggle-row-switch .form-check-input:checked {
        border-color: var(--ah-primary);
        background-color: var(--ah-primary);
    }
    .toggle-row-switch .form-check-input:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }
</style>
