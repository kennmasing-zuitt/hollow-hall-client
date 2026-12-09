<script setup>
    // One event in the organiser list: a table row on desktop, a stacked row on mobile.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";
    import { formatDate, formatTime } from "../../../lib/format.js";
    import {
        formatGross,
        PICK_COPY,
        refundLabel,
        soldLabel,
        statusLabel,
        VISIBILITY_COPY,
    } from "../lib/adminEvents.js";

    const props = defineProps({
        event: { type: Object, required: true },
    });

    const editTo = computed(() => ({
        name: "AdminEventEdit",
        params: { id: props.event.id, step: "details" },
    }));
    const title = computed(() => props.event.title || "Untitled event");
    const when = computed(() =>
        props.event.startsAt
            ? `${formatDate(props.event.startsAt)} · ${formatTime(props.event.startsAt)}`
            : "Date not set",
    );
    const percent = computed(() =>
        props.event.capacity
            ? Math.min(100, Math.round((props.event.sold / props.event.capacity) * 100))
            : 0,
    );
    // Draft: no sales yet. Cancelled: what the server says about the refunds, never more.
    const gross = computed(() => {
        if (props.event.status === "cancelled") return refundLabel(props.event);
        if (props.event.status === "draft") return "—";
        return formatGross(props.event.gross);
    });
    const hasChips = computed(
        () => Boolean(props.event.pick) || props.event.visibility === "unlisted",
    );
</script>

<template>
    <li class="event-row" data-test="admin-event-row">
        <RouterLink class="row-thumb" :to="editTo" tabindex="-1" aria-hidden="true">
            <!-- Landscape 72 x 50 (Figma 77-2437), soft mono look. -->
            <EventPhoto
                v-if="event.photo"
                :src="event.photo.src"
                alt=""
                place="thumb"
                ratio="36 / 25"
            />
            <span v-else class="row-thumb-empty" />
        </RouterLink>
        <div class="row-main" data-test="row-main">
            <div class="row-name-line">
                <RouterLink class="row-title" :to="editTo">{{ title }}</RouterLink>
                <span v-if="hasChips" class="row-chips">
                    <span
                        v-if="event.visibility === 'unlisted'"
                        class="row-unlisted"
                        data-test="row-unlisted"
                        >{{ VISIBILITY_COPY.unlisted }}</span
                    >
                    <span v-if="event.pick" class="chip chip-pick row-pick" data-test="row-pick">{{
                        PICK_COPY.label
                    }}</span>
                </span>
            </div>
            <p class="row-venue">{{ event.venue }}</p>
        </div>
        <p class="mono row-date" data-test="row-date">{{ when }}</p>
        <div class="row-meta">
            <p class="label row-status" :class="`is-${event.status}`" data-test="row-status">
                <span class="row-dot" aria-hidden="true" />
                {{ statusLabel(event.status) }}
            </p>
            <span class="row-figures">
                <div class="row-sold">
                    <span class="mono" data-test="row-sold">{{
                        soldLabel(event.sold, event.capacity)
                    }}</span>
                    <span class="row-bar" aria-hidden="true"
                        ><span class="row-bar-fill" :style="{ width: `${percent}%` }"
                    /></span>
                </div>
                <p class="mono row-gross" data-test="row-gross">{{ gross }}</p>
            </span>
        </div>
        <RouterLink class="label row-edit" :to="editTo">
            Edit →<span class="visually-hidden"> {{ title }}</span>
        </RouterLink>
        <span class="row-chevron" aria-hidden="true">›</span>
    </li>
</template>

<style scoped>
    .event-row {
        display: grid;
        grid-template-columns: 72px minmax(0, 1fr) 244px 136px 140px 122px 88px;
        align-items: center;
        height: 80px;
        padding: 0 16px;
        border-bottom: 1px solid var(--ah-rule);
        list-style: none;
    }
    /* The status, sold and gross cells sit straight in the row grid on wide screens. */
    .row-meta,
    .row-figures {
        display: contents;
    }
    .row-thumb {
        display: block;
        width: 72px;
        height: 50px;
    }
    .row-thumb-empty {
        display: block;
        width: 100%;
        height: 100%;
        background: var(--ah-stage);
    }
    .row-main {
        min-width: 0;
        padding-left: 12px;
    }
    .row-name-line {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 12px;
    }
    .row-title {
        color: var(--ah-bone);
        font: 400 1rem/1.4 var(--ah-font-sans);
        text-decoration: none;
    }
    .row-title:hover {
        color: var(--ah-white);
    }
    .row-chips {
        display: inline-flex;
        align-items: center;
        gap: 8px;
    }
    .row-pick {
        padding: 4px 8px;
        font-size: 0.5625rem;
        letter-spacing: 0.3em;
    }
    .row-unlisted {
        padding: 3px 7px;
        border: 1px solid var(--ah-rule);
        color: var(--ah-ash);
        font: 500 0.5625rem/1 var(--ah-font-label);
        letter-spacing: 0.3em;
        text-transform: uppercase;
    }
    .row-venue,
    .row-date,
    .row-gross {
        margin: 0;
        color: var(--ah-ash);
    }
    .row-venue {
        font: 400 0.875rem/1.4 var(--ah-font-sans);
    }
    .row-date {
        white-space: nowrap;
    }
    .row-gross {
        color: var(--ah-bone);
        text-align: right;
        white-space: nowrap;
    }
    .row-status {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        white-space: nowrap;
    }
    .row-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--ah-ash);
    }
    .row-status.is-on_sale {
        color: var(--ah-success);
    }
    .row-status.is-on_sale .row-dot {
        background: var(--ah-success);
    }
    .row-sold {
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 140px;
        white-space: nowrap;
    }
    .row-bar {
        display: block;
        height: 2px;
        background: var(--ah-rule);
    }
    .row-bar-fill {
        display: block;
        height: 100%;
        background: var(--ah-bone);
    }
    .row-edit {
        padding-left: 26px;
        color: var(--ah-bone);
        text-decoration: none;
        white-space: nowrap;
    }
    .row-edit:hover {
        color: var(--ah-signal);
    }
    .row-chevron {
        display: none;
    }

    @media (max-width: 767.98px) {
        .event-row {
            position: relative;
            grid-template-columns: 64px minmax(0, 1fr);
            grid-template-areas:
                "thumb main"
                "thumb date"
                "thumb meta"
                "thumb chips";
            align-items: start;
            gap: 6px 16px;
            height: auto;
            padding: 20px 0;
        }
        .row-thumb {
            grid-area: thumb;
            width: 64px;
            height: 50px;
        }
        /* 64 x 50 on a phone: the photo fills the box instead of keeping 36 / 25. */
        .row-thumb :deep(.photo) {
            height: 100%;
            aspect-ratio: auto !important;
        }
        /* The name block and its chips become grid items so the chips can drop under the status. */
        .row-main,
        .row-name-line {
            display: contents;
        }
        .row-title {
            grid-area: main;
            padding-right: 24px;
            font-size: 1.0625rem;
        }
        /* The whole row opens the event. */
        .row-title::after {
            content: "";
            position: absolute;
            inset: 0;
        }
        .row-chevron {
            position: absolute;
            top: 18px;
            right: 4px;
            display: block;
            color: var(--ah-ash);
            font-size: 1.25rem;
            line-height: 1;
        }
        .row-chips {
            grid-area: chips;
            justify-self: start;
        }
        .row-venue,
        .row-edit,
        .row-bar {
            display: none;
        }
        .row-date {
            grid-area: date;
            font-size: 0.75rem;
        }
        .row-meta {
            grid-area: meta;
            display: flex;
            flex-wrap: wrap;
            align-items: baseline;
            gap: 4px 10px;
        }
        .row-figures {
            display: inline-flex;
            flex-wrap: wrap;
            gap: 0 10px;
        }
        .row-sold {
            display: block;
            width: auto;
            color: var(--ah-bone);
        }
        .row-gross::before {
            content: "· ";
        }
        .row-gross {
            text-align: left;
        }
    }
</style>
