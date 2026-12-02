<script setup>
    // The event summary card and the three steps (a strip on small screens).
    // Tempo-mark style: a short numbered tick, the active one longer and red.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { formatDate, formatTime } from "../../utils/format.js";
    import { STEPS, statusLabel } from "../../utils/adminEvents.js";

    const props = defineProps({
        eventId: { type: String, required: true },
        step: { type: String, required: true },
        title: { type: String, default: "" },
        startsAt: { type: String, default: "" },
        status: { type: String, default: "draft" },
        // { details: true, tickets: false }: steps that are complete.
        done: { type: Object, default: () => ({}) },
    });

    const when = computed(() =>
        props.startsAt ? `${formatDate(props.startsAt)} · ${formatTime(props.startsAt)}` : "",
    );
</script>

<template>
    <aside class="step-side">
        <RouterLink class="label step-back" :to="{ name: 'AdminEvents' }">← All events</RouterLink>
        <div class="step-card">
            <p class="step-card-title">{{ title || "Untitled event" }}</p>
            <p v-if="when" class="mono step-card-line">{{ when }}</p>
            <p class="label step-card-status">{{ statusLabel(status) }}</p>
        </div>
        <nav class="step-nav" aria-label="Steps">
            <RouterLink
                v-for="item in STEPS"
                :key="item.key"
                class="step-link"
                :class="{ 'is-active': item.key === step, 'is-done': done[item.key] }"
                :to="{ name: 'AdminEventEdit', params: { id: eventId, step: item.key } }"
                :aria-current="item.key === step ? 'step' : undefined"
            >
                <span class="step-tick" aria-hidden="true" />
                <span class="mono step-number">{{ item.number }}</span>
                <span class="label step-label">{{ item.label }}</span>
                <i
                    v-if="done[item.key]"
                    class="bi bi-check2 step-check"
                    role="img"
                    aria-label="Done"
                />
            </RouterLink>
        </nav>
        <slot />
    </aside>
</template>

<style scoped>
    .step-side {
        display: flex;
        flex-direction: column;
        gap: 24px;
    }
    .step-back {
        color: var(--ah-ash);
        text-decoration: none;
    }
    .step-back:hover {
        color: var(--ah-signal);
    }
    .step-card {
        padding: 16px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .step-card-title {
        margin: 0 0 4px;
        font: 600 1rem/1.3 var(--ah-font-sans);
    }
    .step-card-line {
        margin: 0 0 8px;
        color: var(--ah-ash);
    }
    .step-card-status {
        margin: 0;
    }
    .step-nav {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .step-link {
        display: grid;
        grid-template-columns: 16px 28px minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        padding: 10px 0;
        color: var(--ah-ash);
        text-decoration: none;
    }
    .step-link:hover {
        color: var(--ah-signal);
    }
    .step-tick {
        height: 1px;
        background: var(--ah-ash);
    }
    .step-link.is-active {
        color: var(--ah-bone);
    }
    .step-link.is-active .step-tick {
        height: 2px;
        background: var(--ah-primary);
    }
    .step-link.is-active .step-number {
        color: var(--ah-signal);
    }
    .step-label {
        color: inherit;
    }
    .step-check {
        color: var(--ah-success);
    }

    @media (max-width: 991.98px) {
        .step-nav {
            flex-direction: row;
            gap: 16px;
            overflow-x: auto;
            scrollbar-width: none;
        }
        .step-link {
            flex: none;
            grid-template-columns: auto auto auto;
            padding: 8px 0;
        }
        .step-tick {
            display: none;
        }
    }
</style>
