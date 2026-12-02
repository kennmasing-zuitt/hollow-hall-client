<script setup>
    // One booking in the My bookings list. The whole row opens the booking details.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import BookingStatus from "../confirmation/BookingStatus.vue";
    import { formatPrice, formatTime } from "../../utils/format.js";
    import { dateBadge } from "../../utils/myBookings.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    const badge = computed(() => dateBadge(props.booking.event.startsAt));
    const venueLine = computed(() => {
        const { venue, startsAt, doorsAt } = props.booking.event;
        return `${venue} · Doors ${formatTime(doorsAt || startsAt)}`;
    });
</script>

<template>
    <RouterLink
        class="booking-row"
        :to="{ name: 'BookingDetail', params: { ref: booking.ref } }"
        data-test="booking-row"
    >
        <div class="booking-row-date mono" aria-hidden="true">
            <span class="booking-row-month">{{ badge.month }}</span>
            <span class="booking-row-day">{{ badge.day }}</span>
            <span class="booking-row-weekday">{{ badge.weekday }}</span>
        </div>
        <div class="booking-row-text">
            <h2 class="booking-row-title">{{ booking.event.title }}</h2>
            <p class="mono booking-row-line">
                <span class="visually-hidden"
                    >{{ badge.weekday }} {{ badge.month }} {{ badge.day }},
                </span>
                {{ venueLine }}
            </p>
            <p class="mono booking-row-line">{{ booking.qty }} × {{ booking.tier.name }}</p>
            <p class="mono booking-row-line booking-row-ref">{{ booking.ref }}</p>
        </div>
        <BookingStatus class="booking-row-status" :status="booking.status" :live="false" />
        <span class="mono booking-row-price">{{ formatPrice(booking.total) }}</span>
        <span class="label booking-row-view">View →</span>
    </RouterLink>
</template>

<style scoped>
    .booking-row {
        display: grid;
        grid-template-columns: 72px minmax(0, 1fr) auto auto auto;
        align-items: center;
        gap: 24px;
        padding: 24px 0;
        border-bottom: 1px solid var(--ah-rule);
        color: var(--ah-bone);
        text-decoration: none;
    }
    .booking-row:hover .booking-row-view,
    .booking-row:focus-visible .booking-row-view {
        color: var(--ah-signal);
    }
    .booking-row-date {
        display: flex;
        flex-direction: column;
        align-items: center;
        color: var(--ah-ash);
        text-transform: uppercase;
    }
    .booking-row-day {
        color: var(--ah-bone);
        font-size: 2rem;
        line-height: 1;
    }
    .booking-row-title {
        margin: 0 0 4px;
        font: 600 1.25rem/1.2 var(--ah-font-sans);
    }
    .booking-row-line {
        margin: 0;
        color: var(--ah-ash);
    }
    .booking-row-ref {
        text-transform: uppercase;
    }
    .booking-row-price {
        min-width: 80px;
        text-align: right;
    }
    @media (max-width: 991.98px) {
        .booking-row {
            gap: 16px;
        }
    }
    @media (max-width: 575.98px) {
        .booking-row {
            grid-template-columns: 56px minmax(0, 1fr);
            gap: 12px 16px;
        }
        .booking-row-status {
            grid-column: 2;
            justify-self: start;
        }
        .booking-row-price {
            grid-column: 2;
            justify-self: start;
            text-align: left;
        }
        .booking-row-view {
            grid-column: 2;
            justify-self: end;
            margin-top: -32px;
        }
    }
</style>
