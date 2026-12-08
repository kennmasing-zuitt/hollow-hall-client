<script setup>
    // One row per tier bought, from `booking.items`: type, "qty × name", unit price, line total.
    // `compact` leaves the prices out (the stat block on the confirmation page, where "General admission" reads "GA"). The booking
    // total is not here: the page that shows it shows it once.
    import { computed } from "vue";
    import { formatPrice } from "../../../lib/format.js";
    import { bookingLines, isVipLine, lineShortName } from "../lib/lines.js";

    const props = defineProps({
        booking: { type: Object, required: true },
        compact: { type: Boolean, default: false },
    });

    const lines = computed(() => bookingLines(props.booking));
</script>

<template>
    <ul class="booking-lines" :class="{ 'booking-lines--compact': compact }">
        <li v-for="line in lines" :key="line.tierId" class="booking-line" data-test="booking-line">
            <span
                v-if="!compact"
                class="label booking-line-type"
                :class="{ 'vip-label': isVipLine(line) }"
                >{{ isVipLine(line) ? "VIP" : "GA" }}</span
            >
            <span class="booking-line-name"
                >{{ line.qty }} × {{ compact ? lineShortName(line) : line.name }}</span
            >
            <template v-if="!compact">
                <span class="mono booking-line-unit" data-test="booking-line-unit"
                    >{{ formatPrice(line.unitPrice)
                    }}<span class="visually-hidden"> each</span></span
                >
                <span class="mono booking-line-total" data-test="booking-line-total">{{
                    formatPrice(line.lineTotal)
                }}</span>
            </template>
        </li>
    </ul>
</template>

<style scoped>
    .booking-lines {
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .booking-line {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: flex-end;
        gap: 4px 16px;
        text-align: right;
        font-variant-numeric: tabular-nums;
    }
    .booking-line + .booking-line {
        margin-top: 8px;
    }
    .booking-line-type {
        color: var(--ah-ash);
    }
    .booking-line-unit {
        color: var(--ah-ash);
    }
    /* In the stat block the lines read as the block's value, one per row. */
    .booking-lines--compact .booking-line {
        display: block;
        text-align: left;
    }
    .booking-lines--compact .booking-line + .booking-line {
        margin-top: 4px;
    }
</style>
