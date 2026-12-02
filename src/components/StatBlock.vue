<script setup>
    // A small label over a bright solid value (DESIGN.md "stat-block").
    // `quiet` sets the value in Instrument Sans instead, for long text such as a venue name.
    defineProps({
        label: { type: String, required: true },
        quiet: { type: Boolean, default: false },
    });
</script>

<template>
    <div class="stat-block">
        <div class="label">{{ label }}</div>
        <div class="stat-value" :class="{ 'stat-value--quiet': quiet }"><slot /></div>
    </div>
</template>

<style scoped>
    .stat-block {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
    }
    .stat-value {
        font: 800 2.5rem/1 var(--ah-font-display);
        text-transform: uppercase;
        color: var(--ah-white);
    }
    .stat-value--quiet {
        font: 400 1rem/1.4 var(--ah-font-sans);
        text-transform: none;
        color: var(--ah-bone);
    }
</style>
