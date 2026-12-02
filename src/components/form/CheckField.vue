<script setup>
    // The shared checkbox: a real input (hidden but focusable) plus a 20px square box.
    defineProps({
        modelValue: { type: Boolean, default: false },
        label: { type: String, required: true },
        name: { type: String, default: undefined },
    });
    defineEmits(["update:modelValue"]);
</script>

<template>
    <label class="check">
        <input
            class="check__input"
            type="checkbox"
            :name="name"
            :checked="modelValue"
            @change="$emit('update:modelValue', $event.target.checked)"
        />
        <span class="check__box" aria-hidden="true"></span>
        <span class="check__label">{{ label }}</span>
    </label>
</template>
