<script setup>
    // Step 3: what must be true before the event can go on sale. The Publish button is in the
    // footer bar; this list explains why it is off.
    import { computed } from "vue";
    import { isReady } from "../../utils/adminEvents.js";

    const props = defineProps({
        // [{ key, label, ok }] from readyCheck()
        items: { type: Array, required: true },
        status: { type: String, default: "draft" },
    });

    const ready = computed(() => isReady(props.items));
    const missing = computed(() => props.items.filter((item) => !item.ok).length);
</script>

<template>
    <section class="checklist" aria-labelledby="ready-heading">
        <h2 id="ready-heading" class="label-lg">Ready check</h2>
        <ul class="checklist-items">
            <li
                v-for="item in items"
                :key="item.key"
                class="checklist-item"
                :class="{ 'is-ok': item.ok }"
                data-test="ready-item"
            >
                <i
                    class="bi checklist-icon"
                    :class="item.ok ? 'bi-check2' : 'bi-x'"
                    role="img"
                    :aria-label="item.ok ? 'Done' : 'Missing'"
                />
                <span>{{ item.label }}</span>
            </li>
        </ul>
        <p class="mono checklist-note" role="status">
            <template v-if="ready && status === 'on_sale'">
                Everything is in place. Publish changes updates the live event.
            </template>
            <template v-else-if="ready">Everything is in place. You can publish.</template>
            <template v-else>
                {{ missing }} {{ missing === 1 ? "thing needs" : "things need" }} fixing before you
                can publish. Go back a step to change them.
            </template>
        </p>
    </section>
</template>

<style scoped>
    .checklist {
        max-width: 560px;
    }
    .checklist-items {
        display: flex;
        flex-direction: column;
        margin: 24px 0 0;
        padding: 0;
        list-style: none;
    }
    .checklist-item {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 14px 0;
        border-bottom: 1px solid var(--ah-rule);
        color: var(--ah-ash);
    }
    .checklist-item.is-ok {
        color: var(--ah-bone);
    }
    .checklist-icon {
        color: var(--ah-signal);
    }
    .is-ok .checklist-icon {
        color: var(--ah-success);
    }
    .checklist-note {
        margin: 24px 0 0;
        color: var(--ah-ash);
    }
</style>
