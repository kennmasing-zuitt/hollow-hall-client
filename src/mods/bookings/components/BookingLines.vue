<script setup>
    // One row per tier bought, from `booking.items`: type, "qty × name", unit price, line total.
    // `compact` only changes the layout (left-aligned rows, for the confirmation stat block and
    // the My bookings row); the same four facts show everywhere. The booking total is not here:
    // the page that shows it shows it once.
    import { computed } from "vue";
    import { formatPrice } from "../../../lib/format.js";
    import { bookingLines, isVipLine } from "../lib/lines.js";

    const props = defineProps({
        booking: { type: Object, required: true },
        compact: { type: Boolean, default: false },
    });

    const lines = computed(() => bookingLines(props.booking));
</script>

<template>
    <ul class="booking-lines" :class="{ 'booking-lines--compact': compact }">
        <li v-for="line in lines" :key="line.tierId" class="booking-line" data-test="booking-line">
            <span class="label booking-line-type" :class="{ 'vip-label': isVipLine(line) }">{{
                isVipLine(line) ? "VIP" : "GA"
            }}</span>
            <span class="booking-line-name">{{ line.qty }} × {{ line.name }}</span>
            <span class="mono booking-line-unit" data-test="booking-line-unit"
                >{{ formatPrice(line.unitPrice) }}<span class="visually-hidden"> each</span></span
            >
            <span class="mono booking-line-total" data-test="booking-line-total">{{
                formatPrice(line.lineTotal)
            }}</span>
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
    /* In the stat block and the list row the lines read left-aligned, one per row. */
    .booking-lines--compact .booking-line {
        justify-content: flex-start;
        text-align: left;
    }
    .booking-lines--compact .booking-line + .booking-line {
        margin-top: 4px;
    }
</style>
