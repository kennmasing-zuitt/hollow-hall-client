<script setup>
    defineProps({
        label: { type: String, default: "Loading" },
    });
</script>

<template>
    <div class="state-block state-loading" role="status" aria-live="polite">
        <div class="spinner-border state-spinner" aria-hidden="true"></div>
        <span class="label">{{ label }}</span>
    </div>
</template>
