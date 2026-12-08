<script setup>
    // The ORDER rows on the booking details page (Figma 51-1306): label left, value right.
    import { computed } from "vue";
    import BookingLines from "./BookingLines.vue";
    import VipInclusions from "./VipInclusions.vue";
    import RefundStatus from "../../refunds/components/RefundStatus.vue";
    import { formatDateTime, formatPaidDate, formatPrice } from "../../../lib/format.js";
    import { vipLines } from "../lib/lines.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    const vips = computed(() => vipLines(props.booking));

    // "₱2,500 · GCash · Apr 1": amount, how it was paid, and the day the payment was verified.
    const paid = computed(() => {
        const { status, total, payment } = props.booking;
        const amount = formatPrice(total);
        if (status === "pending") return `${amount} · payment being checked`;
        if (status === "failed") return "Not paid";
        const parts = [amount, payment.method];
        if (status === "confirmed" && payment.verifiedAt)
            parts.push(formatPaidDate(payment.verifiedAt));
        return parts.join(" · ");
    });
</script>

<template>
    <section class="booking-order" data-test="booking-order">
        <h2 class="label booking-order-heading">Order /</h2>
        <dl class="booking-order-rows">
            <div class="booking-order-row">
                <dt class="label">Order</dt>
                <dd class="mono">{{ booking.ref }}</dd>
            </div>
            <div class="booking-order-row">
                <dt class="label">Tickets</dt>
                <dd class="mono"><BookingLines :booking="booking" /></dd>
            </div>
            <div class="booking-order-row">
                <dt class="label">Paid</dt>
                <dd class="mono" data-test="booking-amount">{{ paid }}</dd>
            </div>
            <div class="booking-order-row">
                <dt class="label">Name</dt>
                <dd class="mono" data-test="booking-name">{{ booking.name }}</dd>
            </div>
            <div
                v-if="booking.status === 'cancelled' && booking.cancelledAt"
                class="booking-order-row"
            >
                <dt class="label">Cancelled</dt>
                <dd class="mono" data-test="booking-cancelled-at">
                    {{ formatDateTime(booking.cancelledAt) }}
                </dd>
            </div>
            <div v-if="booking.status === 'cancelled' && booking.refund" class="booking-order-row">
                <dt class="label">Refund</dt>
                <dd class="mono" data-test="booking-refund">
                    {{ formatPrice(booking.refund.amount) }} ·
                    <RefundStatus :status="booking.refund.status" />
                </dd>
            </div>
        </dl>
        <VipInclusions
            v-for="line in vips"
            :key="line.tierId"
            class="booking-order-vip"
            :tier="line"
        />
    </section>
</template>

<style scoped>
    .booking-order-heading {
        margin: 0;
        color: var(--ah-ash);
    }
    .booking-order-rows {
        margin: 0;
    }
    .booking-order-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
        padding: 12px 0; /* 43px from one row to the next, like the frame */
        border-bottom: 1px solid var(--ah-rule);
    }
    .booking-order-row dt {
        margin: 0;
        color: var(--ah-ash);
    }
    .booking-order-row dd {
        margin: 0;
        text-align: right;
        font-variant-numeric: tabular-nums;
    }
    .booking-order-vip {
        max-width: none;
        margin: 24px 0 0;
    }
</style>
