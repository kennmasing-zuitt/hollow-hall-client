<script setup>
    // Step 3: what must be true before the event can go on sale. The Publish button is in the
    // footer bar and is off while a line is not ok. A neutral line (the optional seat map) is
    // shown quietly and never blocks Publish.
    import FormSection from "../../../components/ui/FormSection.vue";

    defineProps({
        // [{ key, label, short?, ok, neutral? }] from readyCheck(). `short` is the line under 768px.
        items: { type: Array, required: true },
    });
</script>

<template>
    <FormSection label="Ready check" class="checklist">
        <ul class="checklist-items">
            <li
                v-for="item in items"
                :key="item.key"
                class="checklist-item"
                :class="{
                    'is-ok': item.ok && !item.neutral,
                    'is-neutral': item.neutral,
                    'is-missing': !item.ok,
                    'checklist-item--wide': item.neutral,
                }"
                data-test="ready-item"
            >
                <span v-if="item.neutral" class="checklist-icon" role="img" aria-label="Optional"
                    >–</span
                >
                <i
                    v-else
                    class="bi checklist-icon"
                    :class="item.ok ? 'bi-check2' : 'bi-x'"
                    role="img"
                    :aria-label="item.ok ? 'Done' : 'Missing'"
                />
                <span class="checklist-label">{{ item.label }}</span>
                <span v-if="item.short" class="checklist-short">{{ item.short }}</span>
            </li>
        </ul>
    </FormSection>
</template>

<style scoped>
    .checklist-items {
        display: flex;
        flex-direction: column;
        gap: 14px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .checklist-item {
        display: flex;
        align-items: center;
        gap: 14px;
        color: var(--ah-ash);
        font: 400 1rem/1.3 var(--ah-font-sans);
    }
    .checklist-item.is-ok {
        color: var(--ah-white);
    }
    .checklist-item.is-missing {
        color: var(--ah-bone);
    }
    .checklist-icon {
        flex: none;
        width: 16px;
        color: var(--ah-success);
        text-align: center;
    }
    .is-missing .checklist-icon {
        color: var(--ah-signal);
    }
    .is-neutral .checklist-icon {
        color: var(--ah-ash);
    }
    .checklist-short {
        display: none;
    }

    /* The seat map line is only on the desktop frame. */
    @media (max-width: 767.98px) {
        .checklist-item.is-neutral {
            display: none;
        }
        .checklist-label:not(:last-child) {
            display: none;
        }
        .checklist-short {
            display: inline;
        }
    }
</style>
