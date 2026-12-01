<script setup>
    defineProps({
        title: { type: String, required: true },
        message: { type: String, default: "" },
    });
</script>

<template>
    <div class="state-block state-empty">
        <div class="label-lg">{{ title }}</div>
        <p v-if="message" class="state-message">{{ message }}</p>
        <div v-if="$slots.default" class="state-action"><slot /></div>
    </div>
</template>
