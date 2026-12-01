<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { isCancelled, isSoldOut, lowestPrice } from "../../utils/events.js";
    import DateTime from "../DateTime.vue";
    import EventPhoto from "../media/EventPhoto.vue";
    import PriceText from "../Price.vue";

    const props = defineProps({
        event: { type: Object, required: true },
        // Photo beside the text instead of above it (the Tonight list).
        horizontal: { type: Boolean, default: false },
    });

    const price = computed(() => lowestPrice(props.event));
    const cancelled = computed(() => isCancelled(props.event));
    // A cancelled event is never also shown as sold out.
    const soldOut = computed(() => !cancelled.value && isSoldOut(props.event));
    const photo = computed(() => props.event.photo ?? null);
    // The photo is decorative: the event name next to it says the same thing.
    // TODO(EBS-4): small thumbs skip the photo credit; show it on the event page (EBS-5).
    const credit = computed(() => (props.horizontal ? null : (photo.value?.credit ?? null)));
</script>

<template>
    <RouterLink
        class="event-card"
        :class="{ 'event-card--horizontal': horizontal }"
        :to="{ name: 'EventDetail', params: { id: event.id } }"
    >
        <div class="event-card-photo">
            <EventPhoto place="card" :src="photo?.src ?? ''" alt="" :credit="credit" />
        </div>
        <div class="event-card-body">
            <span v-if="cancelled" class="chip chip-sold-out">Cancelled</span>
            <span v-else-if="soldOut" class="chip chip-sold-out">Sold out</span>
            <h3 class="event-card-name" :class="{ 'is-cancelled': cancelled }">
                {{ event.title }}
            </h3>
            <DateTime class="event-meta" :value="event.startsAt" />
            <div class="event-meta">{{ event.venue }}</div>
            <div v-if="price !== null" class="event-meta event-card-price">
                <template v-if="price > 0">From <PriceText :amount="price" /></template>
                <template v-else>Free</template>
            </div>
        </div>
    </RouterLink>
</template>

<style scoped>
    .event-card {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--ah-stage);
        color: var(--ah-bone);
        text-decoration: none;
        transition: background-color 0.3s ease-out;
    }
    .event-card:hover {
        background: var(--ah-haze);
        color: var(--ah-white);
    }
    .event-card-photo {
        flex: none;
    }
    .event-card-body {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 16px;
    }
    .event-card-name {
        margin: 0;
        font: 500 1.5rem/1.25 var(--ah-font-sans);
        color: inherit;
    }
    .event-card-name.is-cancelled {
        text-decoration: line-through;
        color: var(--ah-ash);
    }
    .event-meta {
        color: var(--ah-ash);
    }
    .event-card-price {
        margin-top: 4px;
    }
    .event-card-body .chip {
        margin-bottom: 8px;
    }
    .event-card--horizontal {
        flex-direction: row;
    }
    .event-card--horizontal .event-card-photo {
        width: 40%;
    }
    .event-card--horizontal .event-card-body {
        flex: 1;
        min-width: 0;
        justify-content: center;
    }
    .event-card--horizontal .event-card-name {
        font-size: 1.25rem;
    }
    @media (max-width: 575.98px) {
        .event-card--horizontal {
            flex-direction: column;
        }
        .event-card--horizontal .event-card-photo {
            width: auto;
        }
    }
</style>
