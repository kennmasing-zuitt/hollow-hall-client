<script setup>
    // Event, date, gates and tickets of a booking, as big stat blocks.
    import { computed } from "vue";
    import StatBlock from "../../../components/ui/StatBlock.vue";
    import BookingLines from "./BookingLines.vue";
    import { formatSubBarDate, formatTime } from "../../../lib/format.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    // "SB19 · WAKAS AT SIMULA": the first act, then the title (the same join as the checkout strip).
    const eventName = computed(() =>
        [props.booking.event.acts?.[0], props.booking.event.title].filter(Boolean).join(" · "),
    );

    const isoDate = computed(() => {
        const date = new Date(props.booking.event.startsAt);
        return Number.isNaN(date.getTime()) ? "" : date.toISOString();
    });

    const gates = computed(() =>
        formatTime(props.booking.event.doorsAt || props.booking.event.startsAt),
    );
</script>

<template>
    <div class="booking-facts" data-test="booking-facts">
        <StatBlock label="Event">{{ eventName }}</StatBlock>
        <StatBlock label="Date">
            <time :datetime="isoDate">{{ formatSubBarDate(booking.event.startsAt) }}</time>
        </StatBlock>
        <StatBlock label="Gates">{{ gates }}</StatBlock>
        <StatBlock label="Tickets"><BookingLines :booking="booking" compact /></StatBlock>
    </div>
</template>

<style scoped>
    /* Each ticket line in the big block: the type, the name, then the two prices, stacked, so a
       wrapped name never runs into the type label. */
    .booking-facts :deep(.booking-line) {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-start;
        gap: 4px 16px;
    }
    .booking-facts :deep(.booking-line-type),
    .booking-facts :deep(.booking-line-name) {
        flex: 0 0 100%;
    }
    .booking-facts :deep(.booking-lines--compact .booking-line + .booking-line) {
        margin-top: 12px;
    }
    /* Figma 42-1034: one row, 64px between blocks, centred. */
    .booking-facts {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 32px 64px;
        text-align: left;
    }
    /* Figma 43-1125: blocks in a column on the page's 24px edge. */
    @media (max-width: 767.98px) {
        .booking-facts {
            flex-direction: column;
            align-items: flex-start;
            align-self: stretch;
            gap: 19px;
            /* The Figma sample "SB19 · WAKAS AT SIMULA" is 344px wide, a little over the 342px
               between the page margins, so the blocks may reach 8px into the right margin.
               Longer values wrap. */
            margin-right: -8px;
        }
        /* Long act and title names wrap instead of running off the page. */
        .booking-facts :deep(.stat-value) {
            overflow-wrap: anywhere;
        }
    }
</style>
