<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { formatTime } from "../../utils/format.js";
    import { isCancelled, isSoldOut, lowestPrice } from "../../utils/events.js";
    import DateTime from "../DateTime.vue";
    import PriceText from "../Price.vue";

    const props = defineProps({
        event: { type: Object, required: true },
        // Where the row links. Defaults to the event page.
        to: { type: Object, default: null },
        // Price to show instead of the lowest ticket price (the VIP list shows the VIP price).
        amount: { type: Number, default: null },
    });

    const price = computed(() => props.amount ?? lowestPrice(props.event));
    const target = computed(
        () => props.to ?? { name: "EventDetail", params: { id: props.event.id } },
    );
    const soldOut = computed(() => isSoldOut(props.event));
    const cancelled = computed(() => isCancelled(props.event));
</script>

<template>
    <RouterLink class="event-row" :to="target">
        <div class="event-row-when">
            <DateTime :value="event.startsAt" :with-time="false" />
            <span class="mono">{{ formatTime(event.startsAt) }}</span>
        </div>
        <div class="event-row-main">
            <h3 class="event-row-name">{{ event.title }}</h3>
            <div class="mono event-row-venue">{{ event.venue }}</div>
        </div>
        <div class="event-row-status">
            <span v-if="cancelled" class="mono event-row-cancelled">Cancelled</span>
            <span v-else-if="soldOut" class="chip chip-sold-out">Sold out</span>
            <template v-else-if="price !== null">
                <PriceText v-if="price > 0" :amount="price" />
                <span v-else class="mono">Free</span>
            </template>
        </div>
    </RouterLink>
</template>

<style scoped>
    .event-row {
        display: grid;
        grid-template-columns: 200px minmax(0, 1fr) auto;
        align-items: center;
        gap: 24px;
        padding: 20px 0;
        border-bottom: 1px solid var(--ah-rule);
        color: var(--ah-bone);
        text-decoration: none;
        transition: color 0.3s ease-out;
    }
    .event-row:hover {
        color: var(--ah-white);
    }
    .event-row-when {
        display: flex;
        flex-direction: column;
        gap: 4px;
        color: var(--ah-ash);
    }
    .event-row-name {
        margin: 0;
        font: 500 1.5rem/1.25 var(--ah-font-sans);
        color: inherit;
    }
    .event-row-venue {
        color: var(--ah-ash);
    }
    .event-row-status {
        text-align: right;
        color: var(--ah-white);
    }
    .event-row-cancelled {
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    @media (max-width: 767.98px) {
        .event-row {
            grid-template-columns: 96px minmax(0, 1fr);
            gap: 8px 16px;
        }
        .event-row-name {
            font-size: 1.25rem;
        }
        .event-row-status {
            grid-column: 2;
            text-align: left;
        }
    }
</style>
