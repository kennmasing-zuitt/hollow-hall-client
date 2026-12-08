<script setup>
    // One booking in the My bookings list (Figma 51-1211, 51-2771). The whole row opens the
    // booking details.
    import { computed } from "vue";
    import { RouterLink } from "vue-router";
    import BookingStatus from "./BookingStatus.vue";
    import { formatPrice, formatTime } from "../../../lib/format.js";
    import { bookingTitle, dateBadge } from "../lib/myBookings.js";
    import { bookingLines } from "../lib/lines.js";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    const badge = computed(() => dateBadge(props.booking.event.startsAt));
    const title = computed(() => bookingTitle(props.booking.event));
    const venueLine = computed(() => {
        const { venue, startsAt, doorsAt, doorsLabel } = props.booking.event;
        return `${venue} · ${doorsLabel || "Doors"} ${formatTime(doorsAt || startsAt)}`;
    });
    const lines = computed(() => bookingLines(props.booking));
    const price = computed(() => formatPrice(props.booking.total));
</script>

<template>
    <RouterLink
        class="booking-row"
        :to="{ name: 'BookingDetail', params: { ref: booking.ref } }"
        data-test="booking-row"
    >
        <div class="booking-row-date" aria-hidden="true">
            <span class="label booking-row-month">{{ badge.month }}</span>
            <span class="booking-row-day">{{ badge.day }}</span>
            <span class="label booking-row-weekday">{{ badge.weekday }}</span>
        </div>
        <div class="booking-row-text">
            <h2 class="booking-row-title">{{ title }}</h2>
            <p class="mono booking-row-line booking-row-venue">
                <span class="visually-hidden"
                    >{{ badge.weekday }} {{ badge.month }} {{ badge.day }},
                </span>
                {{ venueLine }}
            </p>
            <p
                v-for="line in lines"
                :key="line.tierId"
                class="mono booking-row-line booking-row-tickets"
                data-test="booking-line"
            >
                {{ line.qty }} × {{ line.name }}
            </p>
            <!-- The reference is not shown in the list (Figma). Screen readers still get it. -->
            <span class="visually-hidden">Order {{ booking.ref }}</span>
        </div>
        <div class="booking-row-end">
            <BookingStatus
                class="booking-row-status"
                :status="booking.status"
                :live="false"
                short
            />
            <span class="booking-row-go">
                <span class="mono booking-row-price">{{ price }}</span>
                <span class="label booking-row-view"
                    ><span class="booking-row-view-word">View </span
                    ><span aria-hidden="true">→</span></span
                >
            </span>
        </div>
    </RouterLink>
</template>

<style scoped>
    .booking-row {
        display: grid;
        grid-template-columns: 72px minmax(0, 1fr) auto;
        align-items: center;
        column-gap: 64px; /* the text column starts at x 200 (64 + 72 + 64) */
        padding: 30px 0;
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
        align-items: flex-start;
        color: var(--ah-ash);
    }
    .booking-row-month,
    .booking-row-weekday {
        line-height: 1.4;
    }
    .booking-row-day {
        color: var(--ah-white);
        font: 800 2.5rem/1 var(--ah-font-display);
    }
    .booking-row-title {
        margin: 0 0 4px;
        color: var(--ah-bone);
        font: 400 1.5rem/1.2 var(--ah-font-sans);
    }
    .booking-row-line {
        margin: 0;
    }
    .booking-row-venue {
        color: var(--ah-ash);
    }
    .booking-row-tickets {
        margin-top: 4px;
        color: var(--ah-bone);
    }
    .booking-row-end,
    .booking-row-go {
        display: flex;
        align-items: center;
        gap: 40px;
    }
    .booking-row-price {
        color: var(--ah-white);
        font-size: 1rem;
        font-weight: 400;
        line-height: 1.2;
    }
    .booking-row-view {
        margin-right: -0.32em; /* the last letter-space, so the arrow ends on x 1376 */
        color: var(--ah-bone);
        white-space: nowrap;
    }
    @media (max-width: 991.98px) {
        .booking-row {
            column-gap: 32px;
        }
        .booking-row-end,
        .booking-row-go {
            gap: 24px;
        }
    }
    @media (max-width: 575.98px) {
        .booking-row {
            /* x 24, a 56px date column, then the text at x 96 (Figma 51-2771) */
            grid-template-columns: 56px minmax(0, 1fr);
            grid-template-areas:
                "date text"
                "date end";
            align-items: start;
            column-gap: 16px;
            padding: 24px 0;
        }
        .booking-row-date {
            grid-area: date;
        }
        .booking-row-text {
            grid-area: text;
        }
        .booking-row-end {
            grid-area: end;
            justify-content: space-between;
            margin-top: 12px;
        }
        .booking-row-go {
            gap: 12px;
        }
        .booking-row-price {
            font-size: 0.875rem;
        }
        .booking-row-view-word {
            display: none;
        }
    }
</style>
