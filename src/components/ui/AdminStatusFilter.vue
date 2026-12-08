<script setup>
    // All · 5 / On sale · 3 / Draft · 1 / Past · 0. The parent owns the selection.
    // Other lists pass their own `options` ([{ key, label }], "" is All), like the enquiries inbox.
    import { STATUS_FILTERS } from "../../mods/admin-events/lib/adminEvents.js";

    defineProps({
        modelValue: { type: String, default: "" },
        // { all, on_sale, draft, past }
        counts: { type: Object, required: true },
        options: { type: Array, default: () => STATUS_FILTERS },
    });
    defineEmits(["update:modelValue"]);
</script>

<template>
    <div class="status-filter" role="group" aria-label="Filter by status">
        <button
            v-for="item in options"
            :key="item.key"
            type="button"
            class="label status-chip"
            :class="{ 'is-active': item.key === modelValue }"
            :aria-pressed="item.key === modelValue"
            @click="$emit('update:modelValue', item.key)"
        >
            {{ item.label }} · {{ counts[item.key || "all"] ?? 0 }}
        </button>
    </div>
</template>

<style scoped>
    .status-filter {
        display: flex;
        gap: 10px;
        overflow-x: auto;
        scrollbar-width: none;
    }
    .status-chip {
        flex: none;
        height: 36px;
        padding: 0 14px;
        letter-spacing: 0.3em;
        border: 1px solid var(--ah-rule);
        background: transparent;
        color: var(--ah-bone);
        white-space: nowrap;
    }
    .status-chip:hover {
        border-color: var(--ah-signal);
        color: var(--ah-signal);
    }
    .status-chip.is-active {
        border-color: var(--ah-bone);
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    @media (max-width: 767.98px) {
        .status-chip {
            height: 32px;
        }
    }
</style>
