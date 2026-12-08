<script setup>
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import { formatClock, formatShortDate, formatTime } from "../../../lib/format.js";
    import { isCancelled, isFewLeft, isSoldOut, lowestPrice } from "../lib/events.js";
    import DateTime from "../../../components/ui/DateTime.vue";
    import PriceText from "../../../components/ui/Price.vue";

    const props = defineProps({
        event: { type: Object, required: true },
        // Where the row links. Defaults to the event page.
        to: { type: Object, default: null },
        // Price to show instead of the lowest ticket price (the VIP list shows the VIP price).
        amount: { type: Number, default: null },
        // The Home "Later this month" row: "APR 25 / 14:00" date, sans venue line with a tag.
        compact: { type: Boolean, default: false },
    });

    const price = computed(() => props.amount ?? lowestPrice(props.event));
    const target = computed(
        () => props.to ?? { name: "EventDetail", params: { id: props.event.id } },
    );
    const soldOut = computed(() => isSoldOut(props.event));
    const cancelled = computed(() => isCancelled(props.event));
    const fewLeft = computed(() => isFewLeft(props.event));
    // The tag after the venue: "BGC, Taguig · Cancelled", "The Basement · Standing".
    // TODO(EBS-29): `admission` is a guess until the API sends it.
    const tag = computed(() => (cancelled.value ? "Cancelled" : (props.event.admission ?? "")));
</script>

<template>
    <RouterLink
        class="event-row"
        :class="{
            'event-row--compact': compact,
            'event-row--few-left': compact && fewLeft && !soldOut && !cancelled,
            'is-cancelled': cancelled,
        }"
        :to="target"
    >
        <div class="event-row-when">
            <template v-if="compact">
                <time class="mono" :datetime="new Date(event.startsAt).toISOString()">
                    <span class="event-row-day">{{ formatShortDate(event.startsAt) }}</span>
                    <span class="event-row-clock">{{ formatClock(event.startsAt) }}</span>
                </time>
            </template>
            <template v-else>
                <DateTime :value="event.startsAt" :with-time="false" />
                <span class="mono">{{ formatTime(event.startsAt) }}</span>
            </template>
        </div>
        <div class="event-row-main">
            <h3 class="event-row-name">{{ event.title }}</h3>
            <div v-if="compact" class="event-row-venue event-row-venue--sans">
                {{ event.venue }}
                <template v-if="tag">
                    <span class="event-row-tag" :class="{ 'event-row-tag--cancelled': cancelled }">
                        · {{ tag }}
                    </span>
                </template>
            </div>
            <div v-else class="mono event-row-venue">{{ event.venue }}</div>
        </div>
        <div class="event-row-status">
            <span v-if="cancelled" class="mono event-row-cancelled">Cancelled</span>
            <span v-else-if="soldOut && !compact" class="chip chip-sold-out">Sold out</span>
            <template v-else-if="price !== null">
                <PriceText v-if="price > 0" :amount="price" />
                <span v-else class="mono">Free</span>
                <template v-if="compact && fewLeft">
                    {{ " " }}
                    <span class="event-row-few-left">Few left</span>
                </template>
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
    .event-row-few-left {
        display: block;
        margin-top: 4px;
        color: var(--ah-signal);
        font: 500 0.6875rem/1.2 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-transform: uppercase;
    }
    .event-row-cancelled {
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    /* Home variant (Figma 61-1820): 120px date column, 28px title, 120px row pitch. */
    .event-row--compact {
        grid-template-columns: 120px minmax(0, 1fr) auto;
        align-items: start;
        gap: 0;
        min-height: 120px;
        padding: 36px 0 20px;
    }
    .event-row--compact .event-row-cancelled {
        color: var(--ah-bone);
    }
    .event-row--compact .event-row-when {
        gap: 0;
    }
    .event-row--compact .event-row-day,
    .event-row--compact .event-row-clock {
        display: block;
    }
    .event-row--compact .event-row-name {
        font-size: 1.75rem;
        line-height: 1.25;
    }
    .event-row-venue--sans {
        margin-top: 2px;
        font: 400 0.875rem/1.4 var(--ah-font-sans);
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
        .event-row--compact {
            grid-template-columns: 72px minmax(0, 1fr);
            gap: 0;
            min-height: 0;
            padding: 24px 0;
        }
        .event-row--compact .event-row-name {
            font-size: 1.0625rem;
        }
        .event-row--compact .event-row-status {
            margin-top: 8px;
        }
        .event-row--compact.is-cancelled .event-row-name {
            color: var(--ah-ash);
        }
        /* Figma 62-1734: CANCELLED under the venue is ash on a phone (bone on desktop). */
        .event-row--compact .event-row-cancelled {
            color: var(--ah-ash);
        }
        /* Figma 62-1734: the few-left status is one signal line, "₱800 · FEW LEFT". */
        .event-row--few-left .event-row-status {
            color: var(--ah-signal);
        }
        .event-row--few-left .event-row-few-left {
            display: inline;
            margin-top: 0;
        }
        .event-row--few-left .event-row-few-left::before {
            content: "· ";
            letter-spacing: 0.24em;
        }
        /* On a phone the status sits under the venue, so the tag would say it twice. */
        .event-row-tag--cancelled {
            display: none;
        }
    }
</style>
