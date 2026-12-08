<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { cardChip } from "../lib/events.js";
    import DateTime from "../../../components/ui/DateTime.vue";
    import EventPhoto from "../../../components/ui/EventPhoto.vue";

    const props = defineProps({
        event: { type: Object, required: true },
        // Photo beside the text instead of above it (the Tonight list).
        horizontal: { type: Boolean, default: false },
        // A small mono line under the venue (the cancelled block says refunds are automatic).
        note: { type: String, default: "" },
        // Dim the whole card (cancelled events in their own block).
        dimmed: { type: Boolean, default: false },
    });

    const CHIP_CLASS = {
        price: "chip chip-price",
        fewLeft: "chip",
        soldOut: "chip chip-sold-out",
        cancelled: "chip chip-dim",
    };

    const chip = computed(() => cardChip(props.event));
    const cancelled = computed(() => chip.value?.kind === "cancelled");
    const photo = computed(() => props.event.photo ?? null);
    // Card images never show the photo credit (DESIGN.md "event-card"); it lives on the event page.
    const ratio = computed(() => (props.horizontal ? "269 / 180" : "3 / 2"));
</script>

<template>
    <RouterLink
        class="event-card"
        :class="{ 'event-card--horizontal': horizontal, 'event-card--dimmed': dimmed }"
        :to="{ name: 'EventDetail', params: { id: event.id } }"
    >
        <div class="event-card-photo">
            <EventPhoto place="card" :src="photo?.src ?? ''" alt="" :credit="null" :ratio="ratio">
                <span v-if="chip" class="event-card-chip" :class="CHIP_CLASS[chip.kind]">
                    {{ chip.label }}
                </span>
            </EventPhoto>
        </div>
        <div class="event-card-body">
            <DateTime class="event-meta" :value="event.startsAt" relative />
            <h3 class="event-card-name" :class="{ 'is-cancelled': cancelled }">
                {{ event.title }}
            </h3>
            <div class="event-card-venue">{{ event.venue }}</div>
            <div v-if="note" class="event-card-note mono">{{ note }}</div>
        </div>
    </RouterLink>
</template>

<style scoped>
    .event-card {
        display: block;
        color: var(--ah-bone);
        text-decoration: none;
    }
    .event-card:hover .event-card-name {
        color: var(--ah-white);
    }
    .event-card-chip {
        position: absolute;
        top: 12px;
        left: 12px;
    }
    .event-card-body {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 16px 0 0;
    }
    .event-meta {
        color: var(--ah-ash);
    }
    .event-card-name {
        margin: 0;
        font: 500 1.5rem/1.25 var(--ah-font-sans);
        color: inherit;
        transition: color 0.3s ease-out;
    }
    .event-card-name.is-cancelled {
        text-decoration: line-through;
        color: var(--ah-ash);
    }
    .event-card-venue {
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        color: var(--ah-ash);
    }
    .event-card-note {
        margin-top: 4px;
        font-size: 0.625rem;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--ah-ash);
    }
    .event-card--dimmed .event-card-photo {
        opacity: 0.55;
    }
    .event-card--horizontal {
        display: flex;
        align-items: center;
        gap: 24px;
    }
    .event-card--horizontal .event-card-photo {
        position: relative;
        flex: none;
        width: 269px;
    }
    .event-card--horizontal .event-card-body {
        flex: 1;
        min-width: 0;
        padding: 0;
    }
    /* 1440 and up: the Tonight photo is 60% of the card and 3:2 (1440: card 640, photo 384x256),
       so it stays larger than a This week photo at every width (home size order: hero > pick of
       the week > Tonight > This week). The text column takes the rest and wraps. */
    @media (min-width: 1440px) {
        .event-card--horizontal .event-card-photo {
            width: 60%;
        }
        .event-card--horizontal .event-card-photo :deep(.photo) {
            aspect-ratio: 3 / 2 !important;
        }
    }
    @media (max-width: 575.98px) {
        .event-card--horizontal {
            display: block;
        }
        .event-card--horizontal .event-card-photo {
            width: auto;
        }
        .event-card--horizontal .event-card-body {
            padding-top: 16px;
        }
    }
</style>
