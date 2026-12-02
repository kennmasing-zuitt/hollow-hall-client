<script setup>
    // Says no real money moves. Shown in the strip and in the summary.
    // TODO(EBS-20): remove once a live provider is connected.
</script>

<template>
    <p class="test-mode label" data-test="test-mode">Test mode · no real money is taken</p>
</template>

<style scoped>
    .test-mode {
        margin: 0;
        color: var(--ah-signal);
    }
</style>
