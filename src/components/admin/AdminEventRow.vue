<script setup>
    // One event in the organiser list: a table row on desktop, a stacked row on mobile.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import EventPhoto from "../media/EventPhoto.vue";
    import { formatDate, formatTime } from "../../utils/format.js";
    import {
        formatGross,
        PICK_COPY,
        soldLabel,
        statusLabel,
        VISIBILITY_COPY,
    } from "../../utils/adminEvents.js";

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
    // Draft: no sales yet. Cancelled: every booking was refunded.
    const gross = computed(() => {
        if (props.event.status === "cancelled") return "Refunded";
        if (props.event.status === "draft") return "—";
        return formatGross(props.event.gross);
    });
</script>

<template>
    <li class="event-row" data-test="admin-event-row">
        <RouterLink class="row-thumb" :to="editTo" tabindex="-1" aria-hidden="true">
            <EventPhoto
                v-if="event.photo"
                :src="event.photo.src"
                alt=""
                place="thumb"
                ratio="1 / 1"
            />
            <span v-else class="row-thumb-empty" />
        </RouterLink>
        <div class="row-main">
            <RouterLink class="row-title" :to="editTo">{{ title }}</RouterLink>
            <p class="row-venue">{{ event.venue }}</p>
        </div>
        <p class="mono row-date" data-test="row-date">{{ when }}</p>
        <p class="label row-status" :class="`is-${event.status}`" data-test="row-status">
            <span class="row-dot" aria-hidden="true" />
            {{ statusLabel(event.status) }}
            <span
                v-if="event.visibility === 'unlisted'"
                class="row-pick"
                data-test="row-unlisted"
                >{{ VISIBILITY_COPY.unlisted }}</span
            >
            <span v-if="event.pick" class="row-pick" data-test="row-pick">{{
                PICK_COPY.label
            }}</span>
        </p>
        <div class="row-sold">
            <span class="mono" data-test="row-sold">{{
                soldLabel(event.sold, event.capacity)
            }}</span>
            <span class="row-bar" aria-hidden="true"
                ><span class="row-bar-fill" :style="{ width: `${percent}%` }"
            /></span>
        </div>
        <p class="mono row-gross" data-test="row-gross">{{ gross }}</p>
        <RouterLink class="label row-edit" :to="editTo">
            Edit<span class="visually-hidden"> {{ title }}</span>
        </RouterLink>
    </li>
</template>

<style scoped>
    .event-row {
        display: grid;
        grid-template-columns: 48px minmax(0, 2.4fr) 1.4fr 1fr 1.4fr 0.8fr 48px;
        align-items: center;
        gap: 16px;
        padding: 14px 0;
        border-bottom: 1px solid var(--ah-rule);
        list-style: none;
    }
    .row-thumb {
        display: block;
        width: 48px;
    }
    .row-thumb-empty {
        display: block;
        aspect-ratio: 1 / 1;
        background: var(--ah-stage);
    }
    .row-title {
        color: var(--ah-bone);
        font: 600 1rem/1.3 var(--ah-font-sans);
        text-decoration: none;
    }
    .row-title:hover {
        color: var(--ah-white);
    }
    .row-venue,
    .row-date,
    .row-gross {
        margin: 0;
        color: var(--ah-ash);
    }
    .row-venue {
        font-size: 0.875rem;
    }
    .row-gross {
        color: var(--ah-bone);
    }
    .row-status {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
    }
    .row-pick {
        color: var(--ah-ash);
    }
    .row-pick::before {
        content: "· ";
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
        color: var(--ah-bone);
        text-decoration: none;
    }
    .row-edit:hover {
        color: var(--ah-signal);
    }

    @media (max-width: 767.98px) {
        .event-row {
            grid-template-columns: 72px minmax(0, 1fr) auto;
            grid-template-areas:
                "thumb main edit"
                "thumb date date"
                "thumb status status"
                "thumb sold gross";
            gap: 6px 16px;
            padding: 20px 0;
        }
        .row-thumb {
            grid-area: thumb;
            width: 72px;
            align-self: start;
        }
        .row-main {
            grid-area: main;
        }
        .row-date {
            grid-area: date;
        }
        .row-status {
            grid-area: status;
        }
        .row-sold {
            grid-area: sold;
        }
        .row-edit {
            grid-area: edit;
        }
        .row-gross {
            grid-area: gross;
        }
        .row-bar {
            display: none;
        }
    }
</style>
