<script setup>
    // Event, date, gates and tickets of a booking, as big stat blocks.
    import { computed } from "vue";
    import DateTime from "../DateTime.vue";
    import StatBlock from "../StatBlock.vue";
    import { formatTime } from "../../utils/format.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    const gates = computed(() =>
        formatTime(props.booking.event.doorsAt || props.booking.event.startsAt),
    );
</script>

<template>
    <div class="booking-facts" data-test="booking-facts">
        <StatBlock label="Event">{{ booking.event.title }}</StatBlock>
        <StatBlock label="Date">
            <DateTime :value="booking.event.startsAt" :with-time="false" />
        </StatBlock>
        <StatBlock label="Gates">{{ gates }}</StatBlock>
        <StatBlock label="Tickets">{{ booking.qty }} × {{ booking.tier.name }}</StatBlock>
    </div>
</template>

<style scoped>
    .booking-facts {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 32px 64px;
        text-align: left;
    }
    /* The date is a <time class="mono">: keep the big stat type. */
    .booking-facts :deep(time) {
        font: inherit;
        letter-spacing: inherit;
    }
    @media (max-width: 767.98px) {
        .booking-facts {
            flex-direction: column;
            align-items: center;
            gap: 24px;
            text-align: center;
        }
        .booking-facts :deep(.stat-block) {
            align-items: center;
        }
    }
</style>
