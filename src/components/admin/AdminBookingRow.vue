<script setup>
    // One booking in the organiser list. The whole row is a link to its details, so it works
    // with a keyboard and a screen reader. Wide screens show a table row; narrow screens stack it.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import BookingStatusLabel from "./BookingStatusLabel.vue";
    import { formatDateTime, formatPrice } from "../../utils/format.js";
    import { ticketsLabel } from "../../utils/adminBookings.js";

    const props = defineProps({
        booking: { type: Object, required: true },
        // The list's search and filters. Opening a booking keeps them in the address.
        query: { type: Object, default: () => ({}) },
    });

    const to = computed(() => ({
        name: "AdminBookingDetail",
        params: { ref: props.booking.ref },
        query: props.query,
    }));
</script>

<template>
    <li class="booking-item" data-test="admin-booking-row">
        <RouterLink class="booking-row" :to="to" :data-ref="booking.ref">
            <span class="mono cell-ref" data-test="row-ref">{{ booking.ref }}</span>
            <span class="cell-who">
                <span class="cell-buyer">
                    <span class="buyer-name" data-test="row-name">{{ booking.name }}</span>
                    <span class="mono buyer-email" data-test="row-email">{{ booking.email }}</span>
                </span>
                <span class="cell-event" data-test="row-event">{{ booking.event.title }}</span>
            </span>
            <span class="mono cell-booked" data-test="row-booked">{{
                formatDateTime(booking.createdAt)
            }}</span>
            <span class="cell-deal">
                <span class="mono cell-tickets" data-test="row-tickets">{{
                    ticketsLabel(booking.qty, booking.tier)
                }}</span>
                <span class="mono cell-total" data-test="row-total">{{
                    formatPrice(booking.total)
                }}</span>
            </span>
            <BookingStatusLabel
                class="cell-status"
                :status="booking.status"
                data-test="row-status"
            />
        </RouterLink>
    </li>
</template>

<style scoped>
    .booking-item {
        border-bottom: 1px solid var(--ah-rule);
        list-style: none;
    }
    .booking-row {
        display: grid;
        /* The same seven columns as the header in AdminBookingsPage. */
        grid-template-columns:
            minmax(150px, 1.3fr) minmax(0, 1.5fr) minmax(0, 1.5fr) minmax(130px, 1.2fr)
            minmax(70px, 0.7fr) minmax(70px, 0.8fr) minmax(100px, 0.9fr);
        align-items: center;
        gap: 16px;
        padding: 14px 8px;
        border-left: 1px solid transparent;
        color: var(--ah-bone);
        text-decoration: none;
        transition: background-color 0.3s ease-out;
    }
    .booking-row:hover {
        background: var(--ah-stage);
    }
    .booking-row:focus-visible {
        outline-offset: -2px;
    }
    .booking-row.router-link-active,
    .booking-row[aria-current="page"] {
        border-left-color: var(--ah-primary);
        background: var(--ah-stage);
    }
    /* On wide screens these wrappers vanish and their children are table cells. */
    .cell-who,
    .cell-deal {
        display: contents;
    }
    .cell-buyer {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .buyer-email {
        overflow: hidden;
        color: var(--ah-ash);
        font-size: 0.6875rem;
        text-overflow: ellipsis;
    }
    .cell-booked {
        color: var(--ah-ash);
    }
    .cell-total {
        text-align: right;
    }

    /* Stacked: reference and status, then "name · event", then "tickets · total" and the time.
       The table gets too tight below 1100px next to the side navigation. */
    @media (max-width: 1099.98px) {
        .booking-row {
            grid-template-columns: minmax(0, 1fr) auto;
            grid-template-areas:
                "ref status"
                "who who"
                "deal booked";
            gap: 6px 16px;
            padding: 16px 0;
            border-left: 0;
        }
        .cell-ref {
            grid-area: ref;
        }
        .cell-status {
            grid-area: status;
        }
        .cell-who {
            display: flex;
            flex-wrap: wrap;
            grid-area: who;
            gap: 0 8px;
        }
        .buyer-email {
            display: none;
        }
        .cell-event::before {
            content: "·";
            margin-right: 8px;
        }
        .cell-deal {
            display: flex;
            grid-area: deal;
            gap: 8px;
            color: var(--ah-ash);
            white-space: nowrap;
        }
        .cell-deal .cell-tickets::after {
            content: " ·";
        }
        .cell-booked {
            grid-area: booked;
            font-size: 0.75rem;
            text-align: right;
        }
    }
</style>
