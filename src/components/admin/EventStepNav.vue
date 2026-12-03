<script setup>
    // The left column of the editor: back link, the event summary card and the three steps.
    // On small screens the steps become a strip of three ticks ("✓ DETAILS", "03 PUBLISH").
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { formatDateTime } from "../../utils/format.js";
    import { STEPS, statusLabel } from "../../utils/adminEvents.js";

    const props = defineProps({
        eventId: { type: String, required: true },
        step: { type: String, required: true },
        title: { type: String, default: "" },
        startsAt: { type: String, default: "" },
        status: { type: String, default: "draft" },
        // The id of the public page, for PREVIEW. Drafts have none yet.
        publicId: { type: String, default: "" },
        // { details: true, tickets: false }: steps that are complete.
        done: { type: Object, default: () => ({}) },
    });

    // "SAT, APR 18 · 18:00 PHT"
    const when = computed(() => (props.startsAt ? formatDateTime(props.startsAt) : ""));
    // A finished step shows a green tick instead of its number, but only once it is behind the open one.
    const showTick = (key) => {
        const index = (name) => STEPS.findIndex((item) => item.key === name);
        return Boolean(props.done[key]) && index(key) < index(props.step);
    };
</script>

<template>
    <aside class="step-side">
        <RouterLink class="label step-back" :to="{ name: 'AdminEvents' }">← All events</RouterLink>
        <div class="step-card">
            <p class="step-card-title">{{ title || "Untitled event" }}</p>
            <p v-if="when" class="mono step-card-line">{{ when }}</p>
            <div class="step-card-foot">
                <p class="label step-card-status" :class="`is-${status}`">
                    <span class="step-dot" aria-hidden="true" />{{ statusLabel(status) }}
                </p>
                <RouterLink
                    v-if="publicId"
                    class="label step-preview"
                    :to="{ name: 'EventDetail', params: { id: publicId } }"
                    target="_blank"
                    >Preview →</RouterLink
                >
                <!-- TODO(EBS-45): a draft has no public page until the admin and public stores merge. -->
                <span v-else class="label step-preview is-off" aria-disabled="true">Preview →</span>
            </div>
        </div>
        <nav class="step-nav" aria-label="Steps">
            <RouterLink
                v-for="item in STEPS"
                :key="item.key"
                class="step-link"
                :class="{ 'is-active': item.key === step, 'is-done': showTick(item.key) }"
                :to="{ name: 'AdminEventEdit', params: { id: eventId, step: item.key } }"
                :aria-current="item.key === step ? 'step' : undefined"
            >
                <span class="mono step-number">
                    <i
                        v-if="showTick(item.key)"
                        class="bi bi-check2 step-check"
                        role="img"
                        aria-label="Done"
                    />
                    <template v-else>{{ item.number }}</template>
                </span>
                <span class="step-label">{{ item.label }}</span>
                <span class="label step-short" aria-hidden="true">{{ item.short }}</span>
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
        padding: 20px;
        border: 1px solid var(--ah-rule);
        background: var(--ah-stage);
    }
    .step-card-title {
        margin: 0 0 8px;
        color: var(--ah-white);
        font: 400 1rem/1.3 var(--ah-font-sans);
    }
    .step-card-line {
        margin: 0 0 16px;
        color: var(--ah-ash);
        font-size: 0.75rem;
        text-transform: uppercase;
    }
    .step-card-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
    }
    .step-card-status {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
    }
    .step-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--ah-ash);
    }
    .step-card-status.is-on_sale .step-dot {
        background: var(--ah-success);
    }
    .step-card-status.is-cancelled .step-dot {
        background: var(--ah-signal);
    }
    .step-preview {
        color: var(--ah-bone);
        text-decoration: none;
    }
    a.step-preview:hover {
        color: var(--ah-signal);
    }
    .step-preview.is-off {
        color: var(--ah-ash);
    }
    .step-nav {
        display: flex;
        flex-direction: column;
        margin-top: 8px;
        border-left: 1px solid var(--ah-rule);
    }
    .step-link {
        position: relative;
        display: flex;
        align-items: center;
        gap: 12px;
        height: 54px;
        padding-left: 14px;
        color: var(--ah-ash);
        font: 400 1rem/1.3 var(--ah-font-sans);
        text-decoration: none;
    }
    .step-link:hover {
        color: var(--ah-bone);
    }
    .step-link.is-active {
        color: var(--ah-white);
    }
    .step-link.is-active::before {
        content: "";
        position: absolute;
        top: 0;
        bottom: 0;
        left: -1px;
        width: 2px;
        background: var(--ah-primary);
    }
    .step-number {
        min-width: 16px;
        color: var(--ah-ash);
        font-size: 0.75rem;
    }
    .step-link.is-active .step-number {
        color: var(--ah-signal);
    }
    .step-check {
        color: var(--ah-success);
        font-size: 1rem;
    }
    .step-short {
        display: none;
    }

    /* Under 768px: three ticks side by side, "✓ DETAILS", "✓ TICKETS", "03 PUBLISH". */
    @media (max-width: 767.98px) {
        .step-side {
            gap: 16px;
        }
        .step-card {
            padding: 16px;
        }
        .step-card-line {
            display: none;
        }
        .step-card {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: center;
            gap: 8px 16px;
        }
        .step-card-title {
            margin: 0;
            font-size: 1.0625rem;
        }
        .step-card-foot {
            display: contents;
        }
        .step-card-status {
            grid-column: 1;
            grid-row: 2;
        }
        .step-preview {
            grid-column: 2;
            grid-row: 1 / span 2;
        }
        .step-nav {
            flex-direction: row;
            gap: 12px;
            margin-top: 0;
            border-left: 0;
        }
        .step-link {
            flex: 1 1 0;
            min-width: 0;
            justify-content: flex-start;
            gap: 8px;
            height: auto;
            padding: 8px 0 0;
            border-top: 2px solid var(--ah-ash);
        }
        .step-link.is-done {
            border-top-color: var(--ah-bone);
        }
        .step-link.is-active {
            border-top-color: var(--ah-primary);
        }
        .step-link.is-active::before {
            display: none;
        }
        .step-label {
            display: none;
        }
        .step-short {
            display: inline;
            color: inherit;
            font-size: 0.6875rem;
        }
        .step-number {
            font-size: 0.6875rem;
        }
        .step-check {
            color: var(--ah-ash);
            font-size: 0.875rem;
        }
    }
</style>
