<script setup>
    // Label / value rows set in mono, like a printed ticket. `rows` is [{ label, value }].
    // Rows without a value are left out.
    import { computed } from "vue";

    const props = defineProps({
        rows: { type: Array, required: true },
    });

    const shown = computed(() => props.rows.filter((row) => row.value));
</script>

<template>
    <dl v-if="shown.length" class="facts mono">
        <div v-for="row in shown" :key="row.label" class="facts-row">
            <dt class="facts-label">{{ row.label }}</dt>
            <dd class="facts-value">{{ row.value }}</dd>
        </div>
    </dl>
</template>

<style scoped>
    .facts {
        margin: 0;
        text-transform: uppercase;
    }
    .facts-row {
        display: flex;
        justify-content: space-between;
        gap: 24px;
        padding: 12px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .facts-row:first-child {
        border-top: 1px solid var(--ah-rule);
    }
    .facts-label {
        flex: none;
        font-weight: 400;
        color: var(--ah-ash);
    }
    .facts-value {
        min-width: 0;
        margin: 0;
        text-align: right;
        color: var(--ah-bone);
        overflow-wrap: anywhere;
    }
</style>
