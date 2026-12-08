<script setup>
    // LIST / CALENDAR, at the right end of the Events toolbar (Figma 77-2437). List is the only
    // view. TODO(EBS-44): the calendar view is a mock, not built. The control shows but is disabled.
</script>

<template>
    <div class="list-toggle" role="group" aria-label="View" data-test="list-toggle">
        <button type="button" class="label list-toggle-item is-active" aria-pressed="true">
            List
        </button>
        <button type="button" class="label list-toggle-item" aria-disabled="true" tabindex="-1">
            Calendar<span class="visually-hidden"> (coming soon)</span>
        </button>
    </div>
</template>

<style scoped>
    .list-toggle {
        display: inline-flex;
        height: 36px;
        border: 1px solid var(--ah-rule);
    }
    .list-toggle-item {
        padding: 0 15px;
        border: 0;
        background: transparent;
        color: var(--ah-bone);
        cursor: default;
    }
    .list-toggle-item.is-active {
        background: var(--ah-bone);
        color: var(--ah-ink);
    }
    .list-toggle-item[aria-disabled="true"] {
        color: var(--ah-ash);
    }
    @media (max-width: 767.98px) {
        .list-toggle {
            display: none;
        }
    }
</style>
