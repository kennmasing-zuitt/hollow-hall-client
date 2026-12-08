<script setup>
    // Label / value rows set in mono, like a printed ticket. `rows` is [{ label, value }].
    // Rows without a value are left out.
    import { computed } from "vue";

    const props = defineProps({
        rows: { type: Array, required: true },
        // plain drops the hairline under each row (the Skybox enquiry panel).
        plain: { type: Boolean, default: false },
    });

    const shown = computed(() => props.rows.filter((row) => row.value));
</script>

<template>
    <dl v-if="shown.length" class="facts mono">
        <div
            v-for="row in shown"
            :key="row.label"
            class="facts-row"
            :class="{ 'facts-row--rule': !plain }"
        >
            <dt class="facts-label">{{ row.label }}</dt>
            <dd class="facts-value">{{ row.value }}</dd>
        </div>
    </dl>
</template>

<style scoped>
    /* Figma 39-644: 43px rows with a hairline under each; labels tiny and tracked, values mono
       in mixed case and right aligned. */
    .facts {
        margin: 0;
    }
    .facts-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        min-height: 43px;
    }
    .facts-row--rule {
        border-bottom: 1px solid var(--ah-rule);
    }
    .facts-label {
        flex: none;
        font: 500 0.6875rem/1.2 var(--ah-font-label);
        letter-spacing: 0.32em;
        text-transform: uppercase;
        color: var(--ah-ash);
    }
    .facts-value {
        min-width: 0;
        margin: 0;
        text-align: right;
        white-space: nowrap;
        color: var(--ah-bone);
    }
</style>
