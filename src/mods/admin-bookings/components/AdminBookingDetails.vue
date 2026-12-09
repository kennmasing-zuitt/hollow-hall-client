<script setup>
    // What the organiser sees of one booking: status, the facts and a short history.
    // Read only. Used in the drawer on wide screens and full screen on narrow ones.
    import { computed } from "vue";
    import BookingStatusLabel from "./BookingStatusLabel.vue";
    import { formatDateTime, formatPrice } from "../../../lib/format.js";
    import { ticketLines } from "../lib/adminBookings.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    // One line per tier: "2 × General admission · ₱2,500 each · ₱5,000".
    const tickets = computed(() => ticketLines(props.booking));
    const paid = computed(() => {
        const { payment, total } = props.booking;
        const parts = [formatPrice(total), payment.method, `ref ${payment.ref}`];
        if (!payment.verifiedAt) parts.push("not verified");
        return parts.join(" · ");
    });

    // Newest first. Only what the booking record can tell.
    const history = computed(() => {
        const { payment, total, createdAt } = props.booking;
        const lines = [];
        if (payment.verifiedAt) {
            lines.push({
                at: payment.verifiedAt,
                text: `Paid ${formatPrice(total)} by ${payment.method}`,
            });
        }
        lines.push({ at: createdAt, text: "Booking started" });
        return lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    });

    const facts = computed(() => [
        { key: "buyer", label: "Buyer", value: props.booking.name },
        { key: "email", label: "Email", value: props.booking.email },
        { key: "event", label: "Event", value: props.booking.event.title },
        { key: "date", label: "Date", value: formatDateTime(props.booking.event.startsAt) },
        {
            key: "paid",
            label: props.booking.payment.verifiedAt ? "Paid" : "Payment",
            value: paid.value,
        },
        { key: "booked", label: "Booked", value: formatDateTime(props.booking.createdAt) },
    ]);
</script>

<template>
    <div class="booking-details" data-test="booking-details">
        <BookingStatusLabel :status="booking.status" data-test="details-status" />

        <dl class="details-list">
            <template v-for="fact in facts" :key="fact.key">
                <div class="details-row">
                    <dt class="label">{{ fact.label }}</dt>
                    <dd class="mono" :data-test="`details-${fact.key}`">{{ fact.value }}</dd>
                </div>
                <div v-if="fact.key === 'date'" class="details-row">
                    <dt class="label">Tickets</dt>
                    <dd class="mono" data-test="details-tickets">
                        <span
                            v-for="(line, index) in tickets"
                            :key="index"
                            class="ticket-line"
                            data-test="details-ticket-line"
                            >{{ line }}</span
                        >
                    </dd>
                </div>
            </template>
        </dl>

        <section class="details-history" aria-labelledby="history-title">
            <h2 id="history-title" class="label">History /</h2>
            <ul class="history-list">
                <li v-for="line in history" :key="line.text" class="mono">
                    {{ formatDateTime(line.at) }} · {{ line.text }}
                </li>
            </ul>
        </section>
    </div>
</template>

<style scoped>
    .booking-details {
        display: flex;
        flex-direction: column;
        gap: 24px;
    }
    .details-list {
        margin: 0;
        border-top: 1px solid var(--ah-rule);
    }
    .details-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 24px;
        padding: 14px 0;
        border-bottom: 1px solid var(--ah-rule);
    }
    .details-row dt {
        flex: none;
    }
    .details-row dd {
        margin: 0;
        min-width: 0;
        color: var(--ah-bone);
        text-align: right;
        overflow-wrap: anywhere;
    }
    .ticket-line {
        display: block;
    }
    .details-history h2 {
        margin: 0 0 12px;
    }
    .history-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 0;
        padding: 0;
        color: var(--ah-ash);
        list-style: none;
    }
</style>
