<script setup>
    import { computed } from "vue";
    import { RouterLink, useRoute } from "vue-router";
    import BookingManage from "../components/bookings/BookingManage.vue";
    import BookingOrder from "../components/bookings/BookingOrder.vue";
    import BookingTicket from "../components/bookings/BookingTicket.vue";
    import EmptyState from "../components/state/EmptyState.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { formatPrice } from "../utils/format.js";
    import { useBookingPoll } from "../utils/useBookingPoll.js";

    // One booking, opened from My bookings. The only input is the reference in the address;
    // everything shown is what the server says now, and a pending booking updates by itself.
    const route = useRoute();
    const { booking, state, gaveUp, load, checkAgain, replace } = useBookingPoll(() =>
        String(route.params.ref),
    );

    // The line in the cancelled band: where the refund is now.
    const refundLine = computed(() => {
        const refund = booking.value?.refund;
        if (!refund) return "";
        const amount = formatPrice(refund.amount);
        if (refund.status === "pending") return `Your refund of ${amount} is being processed.`;
        if (refund.status === "refunded")
            return `${amount} was refunded to your ${booking.value.payment.method}.`;
        return `The refund of ${amount} did not go through.`;
    });
</script>

<template>
    <section class="booking-detail">
        <RouterLink class="label booking-detail-back" to="/my-bookings">← My bookings</RouterLink>

        <LoadingState v-if="state === 'loading'" label="Loading your booking" />

        <EmptyState
            v-else-if="state === 'notFound'"
            heading-tag="h1"
            title="Booking not found"
            message="We could not find that booking in your account."
        >
            <RouterLink class="booking-detail-link" to="/my-bookings">Go to My bookings</RouterLink>
        </EmptyState>

        <ErrorState
            v-else-if="state === 'error'"
            title="We could not load your booking"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />

        <div
            v-if="state === 'ready' && booking.status === 'cancelled'"
            class="booking-detail-band"
            role="status"
            data-test="booking-cancelled-band"
        >
            <p class="label booking-detail-band-label">Booking cancelled</p>
            <p v-if="refundLine" class="booking-detail-band-text">{{ refundLine }}</p>
        </div>

        <div v-if="state === 'ready'" class="row gy-5 booking-detail-body">
            <div class="col-12 col-lg-5">
                <BookingTicket :booking="booking" />
                <div v-if="booking.status === 'pending' && gaveUp" class="booking-detail-wait">
                    <p>Still processing. This is taking longer than usual.</p>
                    <button type="button" class="btn btn-outline" @click="checkAgain">
                        Check again
                    </button>
                </div>
            </div>
            <div class="col-12 col-lg-6 offset-lg-1">
                <BookingOrder :booking="booking" />
                <BookingManage :booking="booking" @cancelled="replace" @refresh="checkAgain" />
            </div>
        </div>
    </section>
</template>

<style scoped>
    .booking-detail {
        padding: 48px 0 128px;
    }
    .booking-detail-back {
        display: inline-block;
        margin-bottom: 40px;
        color: var(--ah-ash);
        text-decoration: none;
    }
    .booking-detail-back:hover {
        color: var(--ah-bone);
    }
    .booking-detail-link {
        color: var(--ah-bone);
        font: 500 0.75rem/1.2 var(--ah-font-label);
        letter-spacing: 0.24em;
        text-decoration: underline;
        text-underline-offset: 4px;
        text-transform: uppercase;
    }
    .booking-detail-link:hover {
        color: var(--ah-signal);
    }
    .booking-detail-band {
        margin: -8px 0 40px;
        padding: 16px 24px;
        border-left: 2px solid var(--ah-ash);
        background: var(--ah-stage);
    }
    .booking-detail-band-label {
        margin: 0 0 4px;
        color: var(--ah-ash);
    }
    .booking-detail-band-text {
        margin: 0;
    }
    .booking-detail-wait {
        margin-top: 24px;
    }
    @media (max-width: 767.98px) {
        .booking-detail {
            padding: 24px 0 96px;
        }
        .booking-detail-back {
            margin-bottom: 24px;
        }
    }
</style>
