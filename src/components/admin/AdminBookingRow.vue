<script setup>
    // One booking in the organiser list. The whole row is a link to its details, so it works
    // with a keyboard and a screen reader. Wide screens show a table row; narrow screens stack it.
    // A Skybox enquiry is not a booking: it shows guests and "On request" and opens the enquiry.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import BookingStatusLabel from "./BookingStatusLabel.vue";
    import { formatPrice } from "../../utils/format.js";
    import { bookedLabel, ticketsLabel } from "../../utils/adminBookings.js";

    const props = defineProps({
        booking: { type: Object, required: true },
        // The list's search and filters. Opening a booking keeps them in the address.
        query: { type: Object, default: () => ({}) },
    });

    const isEnquiry = computed(() => props.booking.status === "enquiry");

    // TODO(EBS-46): the mock inbox does not hold this sample enquiry, so its page says not found.
    const to = computed(() =>
        isEnquiry.value
            ? { name: "AdminEnquiryDetail", params: { ref: props.booking.ref } }
            : {
                  name: "AdminBookingDetail",
                  params: { ref: props.booking.ref },
                  query: props.query,
              },
    );
    const tickets = computed(() =>
        isEnquiry.value
            ? `${props.booking.qty} ${props.booking.qty === 1 ? "guest" : "guests"}`
            : ticketsLabel(props.booking.qty, props.booking.tier),
    );
    const total = computed(() => {
        if (isEnquiry.value) return "On request";
        return props.booking.total === 0 ? "Free" : formatPrice(props.booking.total);
    });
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
                bookedLabel(booking.createdAt)
            }}</span>
            <span class="cell-deal">
                <span class="mono cell-tickets" data-test="row-tickets">{{ tickets }}</span>
                <span class="mono cell-total" data-test="row-total">{{ total }}</span>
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
        /* The same seven columns as the header in AdminBookingsPage (Figma 80-2463, 1440 wide). */
        grid-template-columns:
            minmax(140px, 168fr) minmax(0, 160fr) minmax(0, 206fr) minmax(112px, 136fr)
            minmax(80px, 104fr) minmax(80px, 90fr) minmax(112px, 120fr);
        align-items: center;
        gap: 16px;
        min-height: 67px;
        padding: 12px 16px;
        white-space: nowrap;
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
    .cell-event {
        overflow: hidden;
        font: 400 0.875rem/1.4 var(--ah-font-sans);
        text-overflow: ellipsis;
    }
    .buyer-name {
        font: 400 0.875rem/1.4 var(--ah-font-sans);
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
            min-height: 0;
            padding: 13px 0;
            border-left: 0;
            white-space: normal;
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
